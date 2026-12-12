/**
 * Sincronização offline-first com Turso (libSQL Hrana v2 HTTP) para o dev-server Node.
 * Espelha exatamente o comportamento de src-tauri/src/turso_sync.rs.
 */

export const SYNC_TABLES = [
  ["users", ["id"]],
  ["plugins", ["id"]],
  ["app_settings", ["key"]],
  ["sessions", ["token"]],
  ["user_plugin_prefs", ["user_id", "plugin_id"]],
  ["user_settings", ["user_id", "key"]],
  ["plugin_kv", ["user_id", "plugin_id", "key"]],
  ["test_projects", ["id"]],
  ["api_credentials", ["id"]],
  ["test_environments", ["id"]],
  ["test_modules", ["id"]],
  ["test_module_endpoints", ["id"]],
  ["test_runs", ["id"]],
  ["tasks", ["id"]],
  ["checklist_templates", ["id"]],
  ["checklist_template_items", ["id"]],
  ["task_checklist_items", ["id"]],
];

export function normalizeTursoHttpUrl(raw) {
  const trimmed = String(raw || "").trim().replace(/\/+$/, "");
  if (!trimmed) {
    throw new Error("URL do Turso não informada.");
  }
  let httpUrl = trimmed;
  if (trimmed.startsWith("libsql://")) {
    httpUrl = `https://${trimmed.slice("libsql://".length)}`;
  } else if (trimmed.startsWith("wss://")) {
    httpUrl = `https://${trimmed.slice("wss://".length)}`;
  } else if (trimmed.startsWith("ws://")) {
    httpUrl = `http://${trimmed.slice("ws://".length)}`;
  } else if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
    httpUrl = `https://${trimmed}`;
  }
  return `${httpUrl}/v2/pipeline`;
}

function maskToken(token) {
  const t = String(token || "").trim();
  if (!t) return "";
  if (t.length <= 10) return "••••••••";
  return `${t.slice(0, 5)}••••${t.slice(-4)}`;
}

export function initSyncInfra(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _sync_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS _sync_outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      table_name TEXT NOT NULL,
      pk_json TEXT NOT NULL,
      op TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sync_outbox_table ON _sync_outbox(table_name);
  `);

  const suppressCond =
    "COALESCE((SELECT value FROM _sync_meta WHERE key = 'suppress_triggers'), '0') != '1'";

  let sql = "";
  for (const [table, pkCols] of SYNC_TABLES) {
    const exists = db
      .prepare("SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table)?.cnt;
    if (!exists) continue;

    const newPk = `json_object(${pkCols.map((c) => `'${c}', NEW.${c}`).join(", ")})`;
    const oldPk = `json_object(${pkCols.map((c) => `'${c}', OLD.${c}`).join(", ")})`;
    const extraNew = table === "app_settings" ? " AND NEW.key NOT LIKE 'turso_%'" : "";
    const extraOld = table === "app_settings" ? " AND OLD.key NOT LIKE 'turso_%'" : "";

    sql += `
      DROP TRIGGER IF EXISTS _sync_ai_${table};
      CREATE TRIGGER _sync_ai_${table} AFTER INSERT ON ${table}
      WHEN ${suppressCond}${extraNew}
      BEGIN
        INSERT INTO _sync_outbox (table_name, pk_json, op, created_at)
        VALUES ('${table}', ${newPk}, 'UPSERT', datetime('now'));
      END;

      DROP TRIGGER IF EXISTS _sync_au_${table};
      CREATE TRIGGER _sync_au_${table} AFTER UPDATE ON ${table}
      WHEN ${suppressCond}${extraNew}
      BEGIN
        INSERT INTO _sync_outbox (table_name, pk_json, op, created_at)
        VALUES ('${table}', ${newPk}, 'UPSERT', datetime('now'));
      END;

      DROP TRIGGER IF EXISTS _sync_ad_${table};
      CREATE TRIGGER _sync_ad_${table} AFTER DELETE ON ${table}
      WHEN ${suppressCond}${extraOld}
      BEGIN
        INSERT INTO _sync_outbox (table_name, pk_json, op, created_at)
        VALUES ('${table}', ${oldPk}, 'DELETE', datetime('now'));
      END;
    `;
  }
  db.exec(sql);
}

function readMeta(db, key) {
  return db.prepare("SELECT value FROM _sync_meta WHERE key = ?").get(key)?.value ?? null;
}

function writeMeta(db, key, value) {
  db.prepare(
    "INSERT INTO _sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(key, String(value ?? ""));
}

export function loadConfig(db) {
  return {
    enabled: readMeta(db, "turso_enabled") === "1",
    url: readMeta(db, "turso_url") || "",
    authToken: readMeta(db, "turso_token") || "",
    lastSyncAt: readMeta(db, "turso_last_sync_at") || null,
    lastError: readMeta(db, "turso_last_error") || null,
    online: readMeta(db, "turso_online") === "1",
  };
}

export function getPublicConfig(db) {
  const cfg = loadConfig(db);
  const pendingCount = db.prepare("SELECT COUNT(*) AS cnt FROM _sync_outbox").get()?.cnt ?? 0;
  return {
    enabled: cfg.enabled,
    url: cfg.url,
    hasToken: Boolean(cfg.authToken),
    tokenPreview: maskToken(cfg.authToken),
    pendingCount,
    lastSyncAt: cfg.lastSyncAt,
    lastError: cfg.lastError,
    online: cfg.online,
  };
}

export function saveConfig(db, { enabled, url, authToken }) {
  writeMeta(db, "turso_enabled", enabled ? "1" : "0");
  writeMeta(db, "turso_url", String(url || "").trim());
  if (typeof authToken === "string" && authToken.trim()) {
    writeMeta(db, "turso_token", authToken.trim());
  }
  if (!enabled) {
    writeMeta(db, "turso_online", "0");
    writeMeta(db, "turso_last_error", "");
  }
  return loadConfig(db);
}

function setSyncStatus(db, online, lastError, markSynced) {
  writeMeta(db, "turso_online", online ? "1" : "0");
  writeMeta(db, "turso_last_error", lastError || "");
  if (markSynced) {
    writeMeta(db, "turso_last_sync_at", new Date().toISOString());
  }
}

function toHranaArg(v) {
  if (v === null || v === undefined) return { type: "null" };
  if (typeof v === "boolean") return { type: "integer", value: v ? "1" : "0" };
  if (typeof v === "number") {
    return Number.isInteger(v)
      ? { type: "integer", value: String(v) }
      : { type: "float", value: v };
  }
  if (typeof v === "bigint") return { type: "integer", value: String(v) };
  if (typeof v === "string") return { type: "text", value: v };
  return { type: "text", value: JSON.stringify(v) };
}

function fromHranaCell(cell) {
  if (!cell || cell.type === "null") return null;
  if (cell.type === "integer") return Number.parseInt(cell.value ?? "0", 10);
  if (cell.type === "float") return Number(cell.value ?? 0);
  if (cell.type === "text") return String(cell.value ?? "");
  return null;
}

async function executeTursoPipeline(pipelineUrl, authToken, stmts) {
  if (!stmts.length) return [];

  const requests = stmts.map(([sql, args = []]) => ({
    type: "execute",
    stmt: {
      sql,
      args: args.map(toHranaArg),
    },
  }));
  requests.push({ type: "close" });

  const headers = { "Content-Type": "application/json" };
  if (authToken && authToken.trim()) {
    headers.Authorization = `Bearer ${authToken.trim()}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let resp;
  try {
    resp = await fetch(pipelineUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ requests }),
      signal: controller.signal,
    });
  } catch (err) {
    throw new Error(`Falha de conexão com Turso: ${err.message || err}`);
  } finally {
    clearTimeout(timeout);
  }

  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(`Turso HTTP ${resp.status}: ${body.error || body.message || "Erro HTTP"}`);
  }
  if (!Array.isArray(body.results)) {
    throw new Error("Resposta do Turso sem campo 'results'.");
  }

  const out = [];
  for (const item of body.results) {
    if (item.type === "error") {
      throw new Error(`Erro SQL no Turso: ${item.error?.message || "Erro desconhecido"}`);
    }
    if (item.response?.type === "execute") {
      const result = item.response.result || {};
      out.push({
        cols: (result.cols || []).map((c) => c.name || ""),
        rows: result.rows || [],
      });
    }
  }
  return out;
}

export async function testConnection(url, authToken) {
  const pipelineUrl = normalizeTursoHttpUrl(url);
  const start = Date.now();
  await executeTursoPipeline(pipelineUrl, authToken, [["SELECT 1 AS ok", []]]);
  return Date.now() - start;
}

export async function ensureTursoSchema(db, pipelineUrl, authToken) {
  const createStmts = [];
  const tableCols = new Map();

  for (const [table] of SYNC_TABLES) {
    const row = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table);
    if (!row?.sql) continue;
    const ddl = /IF NOT EXISTS/i.test(row.sql)
      ? row.sql
      : row.sql.replace(/^CREATE TABLE\s+/i, "CREATE TABLE IF NOT EXISTS ");
    createStmts.push([table, ddl]);
    tableCols.set(table, db.prepare(`PRAGMA table_info(${table})`).all());
  }

  const indexRows = db
    .prepare(
      `SELECT sql FROM sqlite_master
       WHERE type = 'index' AND sql IS NOT NULL
         AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'idx_sync_%'`
    )
    .all();

  const indexStmts = indexRows.map((r) => {
    const raw = r.sql;
    if (/IF NOT EXISTS/i.test(raw)) return [raw, []];
    if (/^CREATE UNIQUE INDEX\s+/i.test(raw)) {
      return [raw.replace(/^CREATE UNIQUE INDEX\s+/i, "CREATE UNIQUE INDEX IF NOT EXISTS "), []];
    }
    return [raw.replace(/^CREATE INDEX\s+/i, "CREATE INDEX IF NOT EXISTS "), []];
  });

  if (createStmts.length) {
    await executeTursoPipeline(
      pipelineUrl,
      authToken,
      createStmts.map(([, ddl]) => [ddl, []])
    );

    const pragmaResults = await executeTursoPipeline(
      pipelineUrl,
      authToken,
      createStmts.map(([t]) => [`PRAGMA table_info(${t})`, []])
    );

    const alterStmts = [];
    createStmts.forEach(([table], idx) => {
      const remoteCols = new Set(
        (pragmaResults[idx]?.rows || []).map((r) => r[1]?.value).filter(Boolean)
      );
      const localCols = tableCols.get(table) || [];
      for (const col of localCols) {
        if (!remoteCols.has(col.name)) {
          const typ = (col.type || "TEXT").trim() || "TEXT";
          let alter = `ALTER TABLE ${table} ADD COLUMN ${col.name} ${typ}`;
          if (col.dflt_value !== null && col.dflt_value !== undefined) {
            alter += ` DEFAULT ${col.dflt_value}`;
          } else if (col.notnull) {
            alter += /INT/i.test(typ) ? " NOT NULL DEFAULT 0" : " NOT NULL DEFAULT ''";
          }
          alterStmts.push([alter, []]);
        }
      }
    });

    if (alterStmts.length) {
      await executeTursoPipeline(pipelineUrl, authToken, alterStmts);
    }
  }

  if (indexStmts.length) {
    await executeTursoPipeline(pipelineUrl, authToken, indexStmts);
  }
}

export async function pushOutbox(db) {
  const cfg = loadConfig(db);
  if (!cfg.enabled || !cfg.url.trim()) return 0;

  const pipelineUrl = normalizeTursoHttpUrl(cfg.url);
  let totalPushed = 0;

  while (true) {
    const entries = db
      .prepare("SELECT id, table_name, pk_json, op FROM _sync_outbox ORDER BY id ASC LIMIT 500")
      .all();
    if (!entries.length) break;

    const latestByKey = new Map();
    let maxId = 0;
    for (const e of entries) {
      if (e.id > maxId) maxId = e.id;
      latestByKey.set(`${e.table_name}::${e.pk_json}`, e);
    }

    const stmts = [["PRAGMA foreign_keys = OFF", []]];
    for (const entry of latestByKey.values()) {
      let pkMap = {};
      try {
        pkMap = JSON.parse(entry.pk_json);
      } catch {
        continue;
      }
      const pkKeys = Object.keys(pkMap);
      if (!pkKeys.length) continue;

      if (entry.op === "DELETE") {
        const where = pkKeys.map((k) => `${k} = ?`).join(" AND ");
        stmts.push([`DELETE FROM ${entry.table_name} WHERE ${where}`, pkKeys.map((k) => pkMap[k])]);
      } else {
        const where = pkKeys.map((k) => `${k} = ?`).join(" AND ");
        const row = db
          .prepare(`SELECT * FROM ${entry.table_name} WHERE ${where}`)
          .get(...pkKeys.map((k) => pkMap[k]));
        if (row) {
          const cols = Object.keys(row);
          const placeholders = cols.map(() => "?").join(", ");
          stmts.push([
            `INSERT OR REPLACE INTO ${entry.table_name} (${cols.join(", ")}) VALUES (${placeholders})`,
            cols.map((c) => row[c]),
          ]);
        }
      }
    }
    stmts.push(["PRAGMA foreign_keys = ON", []]);

    if (stmts.length > 2) {
      await executeTursoPipeline(pipelineUrl, cfg.authToken, stmts);
      totalPushed += latestByKey.size;
    }

    db.prepare("DELETE FROM _sync_outbox WHERE id <= ?").run(maxId);
  }

  setSyncStatus(db, true, null, totalPushed > 0);
  return totalPushed;
}

async function seedTursoFromLocal(db, pipelineUrl, authToken) {
  const stmts = [["PRAGMA foreign_keys = OFF", []]];
  let rowCount = 0;

  for (const [table] of SYNC_TABLES) {
    const sql =
      table === "app_settings"
        ? "SELECT * FROM app_settings WHERE key NOT LIKE 'turso_%'"
        : `SELECT * FROM ${table}`;
    let rows = [];
    try {
      rows = db.prepare(sql).all();
    } catch {
      continue;
    }
    for (const row of rows) {
      const cols = Object.keys(row);
      const placeholders = cols.map(() => "?").join(", ");
      stmts.push([
        `INSERT OR REPLACE INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`,
        cols.map((c) => row[c]),
      ]);
      rowCount++;
    }
  }
  stmts.push(["PRAGMA foreign_keys = ON", []]);

  if (rowCount > 0) {
    for (let i = 0; i < stmts.length; i += 150) {
      await executeTursoPipeline(pipelineUrl, authToken, stmts.slice(i, i + 150));
    }
  }
  return rowCount;
}

async function pullFromTurso(db, pipelineUrl, authToken) {
  const selectStmts = SYNC_TABLES.map(([table]) => [
    table === "app_settings"
      ? "SELECT * FROM app_settings WHERE key NOT LIKE 'turso_%'"
      : `SELECT * FROM ${table}`,
    [],
  ]);

  const results = await executeTursoPipeline(pipelineUrl, authToken, selectStmts);
  let pulledRows = 0;

  writeMeta(db, "suppress_triggers", "1");
  db.exec("PRAGMA foreign_keys = OFF;");
  try {
    SYNC_TABLES.forEach(([table], idx) => {
      const res = results[idx];
      if (!res?.cols?.length || !res?.rows?.length) return;
      const placeholders = res.cols.map(() => "?").join(", ");
      const stmt = db.prepare(
        `INSERT OR REPLACE INTO ${table} (${res.cols.join(", ")}) VALUES (${placeholders})`
      );
      for (const row of res.rows) {
        stmt.run(...row.map(fromHranaCell));
        pulledRows++;
      }
    });
  } finally {
    db.exec("PRAGMA foreign_keys = ON;");
    writeMeta(db, "suppress_triggers", "0");
  }

  return pulledRows;
}

export async function syncNow(db) {
  const cfg = loadConfig(db);
  if (!cfg.enabled || !cfg.url.trim()) {
    throw new Error("Sincronização Turso não está habilitada.");
  }

  let pipelineUrl;
  try {
    pipelineUrl = normalizeTursoHttpUrl(cfg.url);
    await ensureTursoSchema(db, pipelineUrl, cfg.authToken);
    const pushed = await pushOutbox(db);

    const cntRes = await executeTursoPipeline(pipelineUrl, cfg.authToken, [
      ["SELECT COUNT(*) AS cnt FROM users", []],
    ]);
    const remoteUsersCount = Number.parseInt(cntRes[0]?.rows?.[0]?.[0]?.value ?? "0", 10) || 0;

    let seeded = 0;
    let pulled = 0;
    if (remoteUsersCount === 0) {
      seeded = await seedTursoFromLocal(db, pipelineUrl, cfg.authToken);
      db.exec("DELETE FROM _sync_outbox;");
    } else {
      pulled = await pullFromTurso(db, pipelineUrl, cfg.authToken);
    }

    setSyncStatus(db, true, null, true);
    const pendingCount = db.prepare("SELECT COUNT(*) AS cnt FROM _sync_outbox").get()?.cnt ?? 0;

    return {
      pushed,
      pulled,
      seeded,
      pendingCount,
      lastSyncAt: new Date().toISOString(),
      online: true,
    };
  } catch (err) {
    setSyncStatus(db, false, err.message || String(err), false);
    throw err;
  }
}

export function startBackgroundSync(db) {
  setInterval(async () => {
    try {
      const cfg = loadConfig(db);
      if (!cfg.enabled || !cfg.url.trim()) return;
      const pending = db.prepare("SELECT COUNT(*) AS cnt FROM _sync_outbox").get()?.cnt ?? 0;
      if (pending > 0) {
        await pushOutbox(db);
      }
    } catch (err) {
      setSyncStatus(db, false, err.message || String(err), false);
    }
  }, 15000);
}

