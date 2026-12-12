/**
 * Servidor local de desenvolvimento (Node 22 + node:sqlite)
 * Espelha exatamente o contrato REST + schema SQLite do backend Rust/Axum em src-tauri/.
 * Permite testar a interface no navegador (`npm run dev:web`) mesmo sem compilar Rust.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { initTestsSchema, handleTestsRoutes } from "./tests-routes.mjs";
import { initManagerSchema, handleManagerRoutes } from "./manager-routes.mjs";
import { initAuthAndMigrateSchema, handleAuthRoutes, getUserFromRequest } from "./auth.mjs";
import {
  initSyncInfra,
  loadConfig as loadTursoConfig,
  getPublicConfig as getTursoPublicConfig,
  saveConfig as saveTursoConfig,
  testConnection as testTursoConnection,
  syncNow as syncTursoNow,
  pushOutbox as pushTursoOutbox,
  startBackgroundSync as startTursoBackgroundSync,
  normalizeTursoHttpUrl,
} from "./turso-sync.mjs";

const execAsync = promisify(exec);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const dataDir = path.join(rootDir, "data");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
};

function tryServeStatic(req, res, pathname) {
  if (req.method !== "GET" || pathname.startsWith("/api/") || !fs.existsSync(distDir)) {
    return false;
  }
  const cleanRel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const resolved = path.resolve(distDir, cleanRel);
  let target = resolved;

  if (!resolved.startsWith(distDir) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    target = path.join(distDir, "index.html");
  }
  if (!fs.existsSync(target)) return false;

  const ext = path.extname(target).toLowerCase();
  const headers = { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" };
  if (ext === ".html") {
    headers["Cache-Control"] = "no-store, no-cache, must-revalidate";
  }
  res.writeHead(200, headers);
  fs.createReadStream(target).pipe(res);
  return true;
}
const pkgVersion = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf-8"));
    return pkg.version || "1.0.0";
  } catch {
    return "1.0.0";
  }
})();
const dbPath = process.env.PROMETHEUS_DB_PATH || path.join(dataDir, "prometheus.db");
const port = Number(process.env.PROMETHEUS_SERVER_PORT || 47821);
const startedAt = Date.now();

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS plugins (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    version TEXT NOT NULL DEFAULT '1.0.0',
    category TEXT NOT NULL DEFAULT 'Geral',
    icon TEXT NOT NULL DEFAULT 'puzzle',
    accent TEXT NOT NULL DEFAULT 'blue',
    kind TEXT NOT NULL DEFAULT 'builtin',
    entry_url TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    pinned INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 100,
    open_count INTEGER NOT NULL DEFAULT 0,
    last_opened_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS plugin_kv (
    plugin_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (plugin_id, key),
    FOREIGN KEY (plugin_id) REFERENCES plugins(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

initTestsSchema(db);
initManagerSchema(db);
initAuthAndMigrateSchema(db);
initSyncInfra(db);
startTursoBackgroundSync(db);

function mapPlugin(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    version: row.version,
    testedForVersion: row.tested_for_version ?? null,
    category: row.category,
    icon: row.icon,
    accent: row.accent,
    kind: row.kind,
    entryUrl: row.entry_url ?? null,
    ownerUserId: row.owner_user_id ?? null,
    enabled: Boolean(row.enabled),
    pinned: Boolean(row.pinned),
    sortOrder: Number(row.sort_order),
    openCount: Number(row.open_count),
    lastOpenedAt: row.last_opened_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function listPlugins(userId) {
  const rows = db
    .prepare(
      `SELECT p.id, p.name, p.description, p.version, p.tested_for_version,
              p.category, p.icon, p.accent, p.kind, p.entry_url, p.owner_user_id,
              COALESCE(upp.enabled, p.enabled) AS enabled,
              COALESCE(upp.pinned, p.pinned) AS pinned,
              p.sort_order,
              COALESCE(upp.open_count, 0) AS open_count,
              upp.last_opened_at AS last_opened_at,
              p.created_at, p.updated_at
       FROM plugins p
       LEFT JOIN user_plugin_prefs upp
         ON upp.plugin_id = p.id AND upp.user_id = ?
       WHERE p.owner_user_id IS NULL OR p.owner_user_id = ?
       ORDER BY pinned DESC, p.sort_order ASC, p.name ASC`
    )
    .all(userId, userId);
  return rows.map(mapPlugin);
}

function getPlugin(id, userId) {
  const row = db
    .prepare(
      `SELECT p.id, p.name, p.description, p.version, p.tested_for_version,
              p.category, p.icon, p.accent, p.kind, p.entry_url, p.owner_user_id,
              COALESCE(upp.enabled, p.enabled) AS enabled,
              COALESCE(upp.pinned, p.pinned) AS pinned,
              p.sort_order,
              COALESCE(upp.open_count, 0) AS open_count,
              upp.last_opened_at AS last_opened_at,
              p.created_at, p.updated_at
       FROM plugins p
       LEFT JOIN user_plugin_prefs upp
         ON upp.plugin_id = p.id AND upp.user_id = ?
       WHERE p.id = ? AND (p.owner_user_id IS NULL OR p.owner_user_id = ?)`
    )
    .get(userId, id, userId);
  return mapPlugin(row);
}

const HIDDEN_INSPECTOR_TABLES = new Set(["users", "sessions", "app_settings"]);

function getTableColumns(tableName) {
  const escaped = tableName.replaceAll('"', '""');
  return db
    .prepare(`PRAGMA table_info("${escaped}")`)
    .all()
    .map((c) => c.name);
}

function listTables(userId) {
  const tables = db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name ASC`
    )
    .all()
    .filter((t) => !DENIED_TABLES_CHECK(t.name));
  return tables.map((t) => {
    const escaped = t.name.replaceAll('"', '""');
    const cols = getTableColumns(t.name);
    if (userId && cols.includes("user_id")) {
      const countRow = db
        .prepare(`SELECT COUNT(*) as total FROM "${escaped}" WHERE user_id = ?`)
        .get(userId);
      return { name: t.name, rowCount: Number(countRow.total) };
    }
    const countRow = db.prepare(`SELECT COUNT(*) as total FROM "${escaped}"`).get();
    return { name: t.name, rowCount: Number(countRow.total) };
  });
}

function DENIED_TABLES_CHECK(name) {
  return HIDDEN_INSPECTOR_TABLES.has(name);
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf-8"));
}

async function fetchGithubPluginFiles(apiUrl) {
  const res = await fetch(apiUrl, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Prometheus-Desktop",
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub API HTTP ${res.status}`);
  }
  const entries = await res.json();
  if (!Array.isArray(entries)) {
    throw new Error("Plugin não encontrado no repositório do GitHub");
  }
  const files = [];
  for (const item of entries) {
    if (item.type === "file" && item.download_url) {
      const fileRes = await fetch(item.download_url, {
        headers: { "User-Agent": "Prometheus-Desktop" },
      });
      if (!fileRes.ok) {
        throw new Error(`Falha ao baixar ${item.path} (HTTP ${fileRes.status})`);
      }
      const content = await fileRes.text();
      files.push({ relPath: item.name, fullPath: item.path, content });
    } else if (item.type === "dir" && item.url) {
      const nested = await fetchGithubPluginFiles(item.url);
      for (const nf of nested) {
        files.push({
          relPath: path.join(item.name, nf.relPath),
          fullPath: nf.fullPath,
          content: nf.content,
        });
      }
    }
  }
  return files;
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    });
    return res.end();
  }

  const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
  const pathname = url.pathname;

  try {
    if (req.method === "GET" && pathname === "/api/health") {
      const totalPlugins = db.prepare(`SELECT COUNT(*) AS total FROM plugins`).get();
      return sendJson(res, 200, {
        ok: true,
        status: "online",
        version: pkgVersion,
        engine: "node-dev-sqlite",
        pid: process.pid,
        host: "127.0.0.1",
        port,
        url: `http://127.0.0.1:${port}`,
        dbPath,
        startedAt: new Date(startedAt).toISOString(),
        startedAtMs: startedAt,
        capabilities: ["plugins", "tests", "manager", "auth", "github-plugins"],
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
        pluginsCount: Number(totalPlugins?.total ?? 0),
        tables: listTables(null),
        timestamp: new Date().toISOString(),
      });
    }

    if (req.method === "POST" && pathname === "/api/admin/shutdown") {
      sendJson(res, 200, { ok: true, shuttingDown: true });
      setTimeout(() => {
        try {
          server.close();
          db.close();
        } catch {}
        process.exit(0);
      }, 60);
      return;
    }

    if (await handleAuthRoutes({ req, res, pathname, db, sendJson, readBody })) {
      return;
    }

    if (pathname.startsWith("/api/")) {
      if (
        ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
        !pathname.startsWith("/api/db/sync/")
      ) {
        res.on("finish", () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            const cfg = loadTursoConfig(db);
            if (cfg.enabled && cfg.url.trim()) {
              pushTursoOutbox(db).catch(() => {});
            }
          }
        });
      }

      const authUser = getUserFromRequest(db, req);
      if (!authUser) {
        return sendJson(res, 401, { ok: false, error: "Autenticação necessária" });
      }
      const userId = authUser.id;

      if (
        await handleTestsRoutes({ req, res, url, pathname, db, sendJson, readBody, userId })
      ) {
        return;
      }

      if (
        await handleManagerRoutes({ req, res, url, pathname, db, sendJson, readBody, userId })
      ) {
        return;
      }

      if (req.method === "GET" && pathname === "/api/plugins") {
        return sendJson(res, 200, { ok: true, plugins: listPlugins(userId) });
      }

      if (req.method === "POST" && pathname === "/api/plugins/sync") {
        const body = await readBody(req);
        const now = new Date().toISOString();
        const stmt = db.prepare(
          `INSERT INTO plugins (
             id, name, description, version, tested_for_version, category, icon, accent, kind,
             entry_url, owner_user_id, enabled, pinned, sort_order, open_count, last_opened_at,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'builtin', NULL, NULL, 1, ?, ?, 0, NULL, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             description = excluded.description,
             version = excluded.version,
             tested_for_version = COALESCE(excluded.tested_for_version, plugins.tested_for_version),
             category = excluded.category,
             icon = excluded.icon,
             accent = excluded.accent,
             kind = 'builtin',
             updated_at = excluded.updated_at`
        );
        const prefStmt = db.prepare(
          `INSERT OR IGNORE INTO user_plugin_prefs (
             user_id, plugin_id, enabled, pinned, open_count, last_opened_at
           ) VALUES (?, ?, 1, ?, 0, NULL)`
        );

        for (const p of body.plugins || []) {
          stmt.run(
            p.id,
            p.name,
            p.description ?? "",
            p.version ?? "1.0.0",
            p.testedForVersion ?? null,
            p.category ?? "Geral",
            p.icon ?? "puzzle",
            p.accent ?? "blue",
            p.pinned ? 1 : 0,
            p.sortOrder ?? 100,
            now,
            now
          );
          prefStmt.run(userId, p.id, p.pinned ? 1 : 0);
        }
        return sendJson(res, 200, { ok: true, plugins: listPlugins(userId) });
      }

      if (req.method === "POST" && pathname === "/api/plugins/install-github") {
        const body = await readBody(req);
        const pluginId = String(body.pluginId || "").trim().toLowerCase();
        if (!/^[a-z0-9-]+$/.test(pluginId)) {
          return sendJson(res, 400, { ok: false, error: "ID de plugin inválido" });
        }
        const pluginsSrcDir = path.join(rootDir, "src", "plugins");
        if (!fs.existsSync(pluginsSrcDir)) {
          return sendJson(res, 400, {
            ok: false,
            requiresWorkspace: true,
            error: "A instalação automática de código-fonte requer o workspace Prometheus com a pasta src/plugins.",
          });
        }

        const apiUrl = `https://api.github.com/repos/QueirozRepos/prometheus/contents/src/plugins/${pluginId}`;
        const files = await fetchGithubPluginFiles(apiUrl);
        if (!files.length) {
          return sendJson(res, 404, { ok: false, error: "Nenhum arquivo encontrado para este plugin no GitHub" });
        }

        const targetDir = path.join(pluginsSrcDir, pluginId);
        fs.mkdirSync(targetDir, { recursive: true });
        for (const file of files) {
          const dest = path.resolve(targetDir, file.relPath);
          if (!dest.startsWith(targetDir)) continue;
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.writeFileSync(dest, file.content, "utf-8");
        }

        let rebuilt = false;
        const viteBin = path.join(rootDir, "node_modules", "vite", "bin", "vite.js");
        const tscBin = path.join(rootDir, "node_modules", "typescript", "bin", "tsc");
        if (fs.existsSync(viteBin) && fs.existsSync(tscBin)) {
          await execAsync(`node "${tscBin}" -b && node "${viteBin}" build`, { cwd: rootDir });
          rebuilt = true;
        }

        return sendJson(res, 200, {
          ok: true,
          pluginId,
          filesCount: files.length,
          rebuilt,
          message: rebuilt
            ? "Plugin baixado do GitHub e compilado com sucesso. Recarregue a página para ativar."
            : "Plugin baixado em src/plugins. Recarregue o ambiente de desenvolvimento para ativar.",
        });
      }

      if (req.method === "POST" && pathname === "/api/plugins") {
        const body = await readBody(req);
        const cleanId = String(body.id || "").trim().toLowerCase();
        if (!cleanId) {
          return sendJson(res, 400, { ok: false, error: "ID do plugin é obrigatório" });
        }
        const now = new Date().toISOString();
        const kind = body.kind === "planned" ? "planned" : "external";
        db.prepare(
          `INSERT INTO plugins (
             id, name, description, version, tested_for_version, category, icon, accent, kind,
             entry_url, owner_user_id, enabled, pinned, sort_order, open_count, last_opened_at,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 200, 0, NULL, ?, ?)`
        ).run(
          cleanId,
          String(body.name || cleanId).trim(),
          String(body.description || "").trim(),
          String(body.version || "1.0.0"),
          body.testedForVersion ? String(body.testedForVersion).trim() : null,
          String(body.category || "Personalizado"),
          String(body.icon || "puzzle"),
          String(body.accent || "blue"),
          kind,
          body.entryUrl || null,
          userId,
          body.pinned ? 1 : 0,
          now,
          now
        );
        db.prepare(
          `INSERT OR REPLACE INTO user_plugin_prefs (
             user_id, plugin_id, enabled, pinned, open_count, last_opened_at
           ) VALUES (?, ?, 1, ?, 0, NULL)`
        ).run(userId, cleanId, body.pinned ? 1 : 0);
        return sendJson(res, 201, { ok: true, plugin: getPlugin(cleanId, userId) });
      }

      const openMatch = pathname.match(/^\/api\/plugins\/([^/]+)\/open$/);
      if (req.method === "POST" && openMatch) {
        const id = decodeURIComponent(openMatch[1]);
        const existing = getPlugin(id, userId);
        if (!existing) {
          return sendJson(res, 404, { ok: false, error: "Plugin não encontrado" });
        }
        const now = new Date().toISOString();
        db.prepare(
          `INSERT INTO user_plugin_prefs (
             user_id, plugin_id, enabled, pinned, open_count, last_opened_at
           ) VALUES (?, ?, ?, ?, 1, ?)
           ON CONFLICT(user_id, plugin_id) DO UPDATE SET
             open_count = user_plugin_prefs.open_count + 1,
             last_opened_at = excluded.last_opened_at`
        ).run(userId, id, existing.enabled ? 1 : 0, existing.pinned ? 1 : 0, now);
        return sendJson(res, 200, { ok: true, plugin: getPlugin(id, userId) });
      }

      const kvListMatch = pathname.match(/^\/api\/plugins\/([^/]+)\/kv$/);
      if (req.method === "GET" && kvListMatch) {
        const id = decodeURIComponent(kvListMatch[1]);
        const rows = db
          .prepare(
            `SELECT plugin_id, key, value_json, updated_at
             FROM plugin_kv
             WHERE plugin_id = ? AND user_id = ?
             ORDER BY updated_at DESC`
          )
          .all(id, userId);
        const items = rows.map((r) => {
          let value = r.value_json;
          try {
            value = JSON.parse(r.value_json);
          } catch {}
          return { pluginId: r.plugin_id, key: r.key, value, updatedAt: r.updated_at };
        });
        return sendJson(res, 200, { ok: true, items });
      }

      const kvKeyMatch = pathname.match(/^\/api\/plugins\/([^/]+)\/kv\/([^/]+)$/);
      if (kvKeyMatch) {
        const id = decodeURIComponent(kvKeyMatch[1]);
        const key = decodeURIComponent(kvKeyMatch[2]);
        if (req.method === "PUT") {
          const body = await readBody(req);
          const now = new Date().toISOString();
          db.prepare(
            `INSERT INTO plugin_kv (plugin_id, user_id, key, value_json, updated_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(plugin_id, user_id, key) DO UPDATE SET
               value_json = excluded.value_json,
               updated_at = excluded.updated_at`
          ).run(id, userId, key, JSON.stringify(body.value ?? null), now);
          return sendJson(res, 200, {
            ok: true,
            item: { pluginId: id, key, value: body.value ?? null, updatedAt: now },
          });
        }
        if (req.method === "DELETE") {
          const result = db
            .prepare(`DELETE FROM plugin_kv WHERE plugin_id = ? AND user_id = ? AND key = ?`)
            .run(id, userId, key);
          return sendJson(res, 200, { ok: true, deleted: result.changes > 0 });
        }
      }

      const pluginMatch = pathname.match(/^\/api\/plugins\/([^/]+)$/);
      if (pluginMatch) {
        const id = decodeURIComponent(pluginMatch[1]);
        if (req.method === "GET") {
          const p = getPlugin(id, userId);
          return p
            ? sendJson(res, 200, { ok: true, plugin: p })
            : sendJson(res, 404, { ok: false, error: "Plugin não encontrado" });
        }
        if (req.method === "PATCH") {
          const existing = getPlugin(id, userId);
          if (!existing) {
            return sendJson(res, 404, { ok: false, error: "Plugin não encontrado" });
          }
          const patch = await readBody(req);
          const now = new Date().toISOString();
          const nextEnabled = (patch.enabled ?? existing.enabled) ? 1 : 0;
          const nextPinned = (patch.pinned ?? existing.pinned) ? 1 : 0;

          db.prepare(
            `INSERT INTO user_plugin_prefs (
               user_id, plugin_id, enabled, pinned, open_count, last_opened_at
             ) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id, plugin_id) DO UPDATE SET
               enabled = excluded.enabled,
               pinned = excluded.pinned`
          ).run(userId, id, nextEnabled, nextPinned, existing.openCount, existing.lastOpenedAt);

          if (existing.ownerUserId === userId) {
            db.prepare(
              `UPDATE plugins
               SET name = ?, description = ?, version = ?, tested_for_version = ?, category = ?, icon = ?, accent = ?,
                   entry_url = ?, sort_order = ?, updated_at = ?
               WHERE id = ? AND owner_user_id = ?`
            ).run(
              patch.name ?? existing.name,
              patch.description ?? existing.description,
              patch.version ?? existing.version,
              patch.testedForVersion !== undefined ? patch.testedForVersion : existing.testedForVersion,
              patch.category ?? existing.category,
              patch.icon ?? existing.icon,
              patch.accent ?? existing.accent,
              patch.entryUrl !== undefined ? patch.entryUrl : existing.entryUrl,
              patch.sortOrder ?? existing.sortOrder,
              now,
              id,
              userId
            );
          }
          return sendJson(res, 200, { ok: true, plugin: getPlugin(id, userId) });
        }
        if (req.method === "DELETE") {
          const existing = getPlugin(id, userId);
          if (!existing) {
            return sendJson(res, 404, { ok: false, error: "Plugin não encontrado" });
          }
          if (existing.ownerUserId !== userId) {
            return sendJson(res, 403, { ok: false, error: "Apenas plugins personalizados da sua conta podem ser removidos" });
          }
          const result = db
            .prepare(`DELETE FROM plugins WHERE id = ? AND owner_user_id = ?`)
            .run(id, userId);
          return result.changes > 0
            ? sendJson(res, 200, { ok: true, deleted: id })
            : sendJson(res, 404, { ok: false, error: "Plugin não encontrado" });
        }
      }

      if (req.method === "GET" && pathname === "/api/settings") {
        const rows = db
          .prepare(`SELECT key, value_json FROM user_settings WHERE user_id = ? ORDER BY key ASC`)
          .all(userId);
        const settings = {};
        for (const r of rows) {
          try {
            settings[r.key] = JSON.parse(r.value_json);
          } catch {
            settings[r.key] = r.value_json;
          }
        }
        return sendJson(res, 200, { ok: true, settings });
      }

      const settingMatch = pathname.match(/^\/api\/settings\/([^/]+)$/);
      if (req.method === "PUT" && settingMatch) {
        const key = decodeURIComponent(settingMatch[1]);
        const body = await readBody(req);
        const now = new Date().toISOString();
        db.prepare(
          `INSERT INTO user_settings (user_id, key, value_json, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
        ).run(userId, key, JSON.stringify(body.value ?? null), now);
        return sendJson(res, 200, { ok: true, key });
      }

      if (req.method === "GET" && pathname === "/api/db/tables") {
        return sendJson(res, 200, { ok: true, tables: listTables(userId) });
      }

      if (req.method === "GET" && pathname === "/api/db/sync/config") {
        return sendJson(res, 200, { ok: true, config: getTursoPublicConfig(db) });
      }

      if (req.method === "GET" && pathname === "/api/db/sync/status") {
        return sendJson(res, 200, { ok: true, status: getTursoPublicConfig(db) });
      }

      if (req.method === "POST" && pathname === "/api/db/sync/test") {
        const body = await readBody(req);
        const stored = loadTursoConfig(db);
        const token =
          typeof body.authToken === "string" && body.authToken.trim()
            ? body.authToken.trim()
            : stored.authToken;
        try {
          const latencyMs = await testTursoConnection(body.url, token);
          return sendJson(res, 200, { ok: true, latencyMs });
        } catch (err) {
          return sendJson(res, 502, { ok: false, error: err.message || String(err) });
        }
      }

      if (req.method === "PUT" && pathname === "/api/db/sync/config") {
        const body = await readBody(req);
        const enabled = Boolean(body.enabled);
        const urlStr = String(body.url || "");
        if (enabled) {
          try {
            normalizeTursoHttpUrl(urlStr);
          } catch (err) {
            return sendJson(res, 400, { ok: false, error: err.message });
          }
        }
        saveTursoConfig(db, {
          enabled,
          url: urlStr,
          authToken: typeof body.authToken === "string" ? body.authToken : undefined,
        });
        let syncResult = null;
        if (enabled) {
          try {
            syncResult = await syncTursoNow(db);
          } catch (err) {
            return sendJson(res, 502, {
              ok: false,
              error: err.message || String(err),
              config: getTursoPublicConfig(db),
            });
          }
        }
        return sendJson(res, 200, {
          ok: true,
          config: getTursoPublicConfig(db),
          syncResult,
        });
      }

      if (req.method === "POST" && pathname === "/api/db/sync/now") {
        try {
          const syncResult = await syncTursoNow(db);
          return sendJson(res, 200, {
            ok: true,
            syncResult,
            config: getTursoPublicConfig(db),
          });
        } catch (err) {
          return sendJson(res, 502, { ok: false, error: err.message || String(err) });
        }
      }

      const tableMatch = pathname.match(/^\/api\/db\/tables\/([^/]+)$/);
      if (req.method === "GET" && tableMatch) {
        const name = decodeURIComponent(tableMatch[1]);
        if (DENIED_TABLES_CHECK(name)) {
          return sendJson(res, 403, { ok: false, error: "Tabela protegida" });
        }
        const valid = db
          .prepare(
            `SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? AND name NOT LIKE 'sqlite_%'`
          )
          .get(name);
        if (!valid) {
          return sendJson(res, 404, { ok: false, error: "Tabela não encontrada" });
        }
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50), 1), 200);
        const escaped = valid.name.replaceAll('"', '""');
        const columns = getTableColumns(valid.name);
        const rows = columns.includes("user_id")
          ? db.prepare(`SELECT * FROM "${escaped}" WHERE user_id = ? LIMIT ?`).all(userId, limit)
          : db.prepare(`SELECT * FROM "${escaped}" LIMIT ?`).all(limit);
        return sendJson(res, 200, {
          ok: true,
          data: { table: valid.name, columns, rows },
        });
      }

      return sendJson(res, 404, { ok: false, error: "Endpoint não encontrado" });
    }

    if (tryServeStatic(req, res, pathname)) {
      return;
    }

    return sendJson(res, 404, { ok: false, error: "Endpoint não encontrado" });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: String(err?.message || err) });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[Prometheus • Dev Server] http://127.0.0.1:${port}`);
  console.log(`[Prometheus • SQLite]     ${dbPath}`);
});
