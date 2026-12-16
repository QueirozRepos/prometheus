/**
 * Autenticação local, gerenciamento de sessão, isolamento por usuário e migração de dados.
 * Hash PBKDF2-SHA256 (100.000 iterações) compatível 100% com o backend Rust/Tauri.
 */
import crypto from "node:crypto";

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_KEYLEN = 32;
const SESSION_TTL_DAYS = 30;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.pbkdf2Sync(
    String(password),
    salt,
    PBKDF2_ITERATIONS,
    PBKDF2_KEYLEN,
    "sha256"
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;

  const iterations = Number(parts[1]);
  const salt = Buffer.from(parts[2], "hex");
  const expected = Buffer.from(parts[3], "hex");
  if (!Number.isFinite(iterations) || iterations < 1000 || !salt.length || !expected.length) {
    return false;
  }

  const derived = crypto.pbkdf2Sync(
    String(password),
    salt,
    iterations,
    expected.length,
    "sha256"
  );
  return crypto.timingSafeEqual(derived, expected);
}

function getTableColumns(db, tableName) {
  try {
    return db
      .prepare(`PRAGMA table_info("${tableName.replaceAll('"', '""')}")`)
      .all()
      .map((c) => c.name);
  } catch {
    return [];
  }
}

function tableExists(db, tableName) {
  return Boolean(
    db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`)
      .get(tableName)
  );
}

function ensureColumn(db, tableName, colName, colDef) {
  if (!tableExists(db, tableName)) return;
  const cols = getTableColumns(db, tableName);
  if (!cols.includes(colName)) {
    db.exec(`ALTER TABLE "${tableName}" ADD COLUMN ${colName} ${colDef}`);
  }
}

export function initAuthAndMigrateSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_plugin_prefs (
      user_id TEXT NOT NULL,
      plugin_id TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      pinned INTEGER NOT NULL DEFAULT 0,
      open_count INTEGER NOT NULL DEFAULT 0,
      last_opened_at TEXT,
      PRIMARY KEY (user_id, plugin_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (plugin_id) REFERENCES plugins(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // 1. Garante colunas em plugins e verifica se já existe algum usuário para migração legada
  ensureColumn(db, "plugins", "tested_for_version", "TEXT DEFAULT '1.0.0'");
  ensureColumn(db, "plugins", "owner_user_id", "TEXT");

  const firstUser = db
    .prepare(`SELECT id FROM users ORDER BY created_at ASC LIMIT 1`)
    .get();

  if (!firstUser) {
    if (tableExists(db, "plugin_kv")) {
      const kvCols = getTableColumns(db, "plugin_kv");
      if (!kvCols.includes("user_id")) {
        db.exec(`
          DROP TABLE IF EXISTS plugin_kv;
          CREATE TABLE plugin_kv (
            user_id TEXT NOT NULL,
            plugin_id TEXT NOT NULL,
            key TEXT NOT NULL,
            value_json TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (user_id, plugin_id, key),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (plugin_id) REFERENCES plugins(id) ON DELETE CASCADE
          );
        `);
      }
    }
    return;
  }

  const ownerId = firstUser.id;

  // Copia preferências iniciais para o usuário principal se ainda não tiver prefs
  const existingPrefsCount = Number(
    db.prepare(`SELECT COUNT(*) as c FROM user_plugin_prefs WHERE user_id = ?`).get(ownerId).c || 0
  );
  if (existingPrefsCount === 0 && tableExists(db, "plugins")) {
    db.prepare(
      `INSERT OR IGNORE INTO user_plugin_prefs (user_id, plugin_id, enabled, pinned, open_count, last_opened_at)
       SELECT ?, id, enabled, pinned, open_count, last_opened_at FROM plugins`
    ).run(ownerId);
    // Plugins não-builtin existentes passam a pertencer ao usuário principal
    db.prepare(
      `UPDATE plugins SET owner_user_id = ? WHERE kind != 'builtin' AND (owner_user_id IS NULL OR owner_user_id = '')`
    ).run(ownerId);
  }

  // 3. Migra app_settings -> user_settings para o usuário principal
  if (tableExists(db, "app_settings")) {
    const hasUserSettings = Number(
      db.prepare(`SELECT COUNT(*) as c FROM user_settings WHERE user_id = ?`).get(ownerId).c || 0
    );
    if (hasUserSettings === 0) {
      db.prepare(
        `INSERT OR IGNORE INTO user_settings (user_id, key, value_json, updated_at)
         SELECT ?, key, value_json, updated_at FROM app_settings`
      ).run(ownerId);
    }
  }

  // 4. Migra plugin_kv para incluir user_id na chave primária
  if (tableExists(db, "plugin_kv")) {
    const kvCols = getTableColumns(db, "plugin_kv");
    if (!kvCols.includes("user_id")) {
      db.exec(`
        PRAGMA foreign_keys = OFF;
        BEGIN;
        ALTER TABLE plugin_kv RENAME TO plugin_kv_old;
        CREATE TABLE plugin_kv (
          user_id TEXT NOT NULL,
          plugin_id TEXT NOT NULL,
          key TEXT NOT NULL,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (user_id, plugin_id, key),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (plugin_id) REFERENCES plugins(id) ON DELETE CASCADE
        );
        INSERT OR IGNORE INTO plugin_kv (user_id, plugin_id, key, value_json, updated_at)
        SELECT '${ownerId}', plugin_id, key, value_json, updated_at FROM plugin_kv_old;
        DROP TABLE plugin_kv_old;
        COMMIT;
        PRAGMA foreign_keys = ON;
      `);
    }
  }

  // 5. Migra Central de Testes para isolamento por user_id
  if (tableExists(db, "test_projects")) {
    const tpCols = getTableColumns(db, "test_projects");
    if (!tpCols.includes("user_id")) {
      db.exec(`
        PRAGMA foreign_keys = OFF;
        BEGIN;
        ALTER TABLE test_projects RENAME TO test_projects_old;
        CREATE TABLE test_projects (
          id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          description TEXT DEFAULT '',
          icon TEXT DEFAULT 'fa-globe',
          is_default INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id, user_id)
        );
        INSERT OR IGNORE INTO test_projects (id, user_id, name, description, icon, is_default, created_at, updated_at)
        SELECT id, '${ownerId}', name, description, icon, is_default, created_at, updated_at FROM test_projects_old;
        DROP TABLE test_projects_old;
        COMMIT;
        PRAGMA foreign_keys = ON;
      `);
    }
  }

  if (tableExists(db, "api_credentials")) {
    const credCols = getTableColumns(db, "api_credentials");
    if (!credCols.includes("user_id")) {
      db.exec(`
        PRAGMA foreign_keys = OFF;
        BEGIN;
        ALTER TABLE api_credentials RENAME TO api_credentials_old;
        CREATE TABLE api_credentials (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          var_name TEXT NOT NULL,
          key_value TEXT NOT NULL,
          description TEXT DEFAULT '',
          project_id TEXT DEFAULT 'all',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (user_id, var_name)
        );
        INSERT INTO api_credentials (id, user_id, var_name, key_value, description, project_id, created_at, updated_at)
        SELECT id, '${ownerId}', var_name, key_value, description, project_id, created_at, updated_at FROM api_credentials_old;
        DROP TABLE api_credentials_old;
        CREATE INDEX IF NOT EXISTS idx_api_credentials_var ON api_credentials(user_id, var_name);
        COMMIT;
        PRAGMA foreign_keys = ON;
      `);
    }
  }

  ensureColumn(db, "test_environments", "user_id", `TEXT NOT NULL DEFAULT '${ownerId}'`);
  ensureColumn(db, "test_modules", "user_id", `TEXT NOT NULL DEFAULT '${ownerId}'`);
  ensureColumn(db, "test_runs", "user_id", `TEXT NOT NULL DEFAULT '${ownerId}'`);

  // 6. Migra Gerenciador de Projetos para isolamento por user_id
  ensureColumn(db, "tasks", "user_id", `TEXT NOT NULL DEFAULT '${ownerId}'`);
  ensureColumn(db, "checklist_templates", "user_id", `TEXT NOT NULL DEFAULT '${ownerId}'`);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_test_envs_user ON test_environments(user_id, project_id);
    CREATE INDEX IF NOT EXISTS idx_test_mods_user ON test_modules(user_id, project_id);
    CREATE INDEX IF NOT EXISTS idx_test_runs_user ON test_runs(user_id, project_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id, parent_id);
    CREATE INDEX IF NOT EXISTS idx_tpls_user ON checklist_templates(user_id);
  `);
}

export function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 86400 * 1000);
  db.prepare(
    `INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`
  ).run(token, userId, now.toISOString(), expires.toISOString());
  return token;
}

export function getUserFromRequest(db, req) {
  const auth = req.headers?.authorization || "";
  const match = String(auth).match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token) return null;

  const row = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token);
  if (!row) return null;

  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
    return null;
  }

  return {
    id: row.id,
    username: row.username,
    email: row.email,
    createdAt: row.created_at,
    token,
  };
}

export async function handleAuthRoutes({ req, res, pathname, db, sendJson, readBody }) {
  if (!pathname.startsWith("/api/auth/")) return false;

  if (req.method === "POST" && pathname === "/api/auth/register") {
    const body = await readBody(req);
    const username = String(body.username || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
      sendJson(res, 400, {
        ok: false,
        error: "Nome de usuário deve ter 3–32 caracteres (letras, números, _, . ou -).",
      });
      return true;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      sendJson(res, 400, { ok: false, error: "Informe um e-mail válido." });
      return true;
    }
    if (password.length < 6) {
      sendJson(res, 400, { ok: false, error: "A senha deve ter pelo menos 6 caracteres." });
      return true;
    }

    const exists = db
      .prepare(`SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)`)
      .get(username, email);
    if (exists) {
      sendJson(res, 409, {
        ok: false,
        error: "Nome de usuário ou e-mail já cadastrado.",
      });
      return true;
    }

    const userId = `usr_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, username, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`
    ).run(userId, username, email, hashPassword(password), now);

    // Seed inicial de projetos de teste apenas para esta nova conta
    db.prepare(
      `INSERT OR IGNORE INTO test_projects (id, user_id, name, description, icon, is_default)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run("site", userId, "Site Principal", "APIs e Endpoints do Portal / Site Principal", "fa-globe", 1);

    const token = createSession(db, userId);
    sendJson(res, 201, {
      ok: true,
      token,
      user: { id: userId, username, email, createdAt: now },
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/auth/login") {
    const body = await readBody(req);
    const identifier = String(body.identifier || body.username || body.email || "").trim();
    const password = String(body.password || "");

    if (!identifier || !password) {
      sendJson(res, 400, { ok: false, error: "Informe usuário/e-mail e senha." });
      return true;
    }

    const user = db
      .prepare(
        `SELECT id, username, email, password_hash, created_at
         FROM users
         WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)`
      )
      .get(identifier, identifier);

    if (!user || !verifyPassword(password, user.password_hash)) {
      sendJson(res, 401, { ok: false, error: "Usuário/e-mail ou senha inválidos." });
      return true;
    }

    const token = createSession(db, user.id);
    sendJson(res, 200, {
      ok: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        createdAt: user.created_at,
      },
    });
    return true;
  }

  if (req.method === "GET" && pathname === "/api/auth/me") {
    const user = getUserFromRequest(db, req);
    if (!user) {
      sendJson(res, 401, { ok: false, error: "Sessão expirada ou não autenticada." });
      return true;
    }
    sendJson(res, 200, {
      ok: true,
      user: { id: user.id, username: user.username, email: user.email, createdAt: user.createdAt },
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/auth/logout") {
    const user = getUserFromRequest(db, req);
    if (user?.token) {
      db.prepare(`DELETE FROM sessions WHERE token = ?`).run(user.token);
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}
