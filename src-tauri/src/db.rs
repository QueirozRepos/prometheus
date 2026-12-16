use chrono::Utc;
use rusqlite::{params, types::ValueRef, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginRecord {
    pub id: String,
    pub name: String,
    pub description: String,
    pub version: String,
    pub tested_for_version: Option<String>,
    pub category: String,
    pub icon: String,
    pub accent: String,
    pub kind: String,
    pub entry_url: Option<String>,
    pub owner_user_id: Option<String>,
    pub enabled: bool,
    pub pinned: bool,
    pub sort_order: i64,
    pub open_count: i64,
    pub last_opened_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPluginInput {
    pub id: String,
    pub name: String,
    pub description: String,
    pub version: String,
    pub tested_for_version: Option<String>,
    pub category: String,
    pub icon: String,
    pub accent: String,
    pub sort_order: Option<i64>,
    pub pinned: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatePluginInput {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub version: Option<String>,
    pub tested_for_version: Option<String>,
    pub category: Option<String>,
    pub icon: Option<String>,
    pub accent: Option<String>,
    pub kind: Option<String>,
    pub entry_url: Option<String>,
    pub pinned: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdatePluginInput {
    pub name: Option<String>,
    pub description: Option<String>,
    pub version: Option<String>,
    pub tested_for_version: Option<String>,
    pub category: Option<String>,
    pub icon: Option<String>,
    pub accent: Option<String>,
    pub entry_url: Option<String>,
    pub enabled: Option<bool>,
    pub pinned: Option<bool>,
    pub sort_order: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KvItem {
    pub plugin_id: String,
    pub key: String,
    pub value: Value,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableSummary {
    pub name: String,
    pub row_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableRowsResponse {
    pub table: String,
    pub columns: Vec<String>,
    pub rows: Vec<Map<String, Value>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbBackupInfo {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub created_at: String,
    pub reason: String,
}

pub struct Database {
    conn: Mutex<Connection>,
    path: PathBuf,
}

impl Database {
    fn configure_and_migrate(conn: &Connection) -> Result<(), String> {
        conn.execute_batch(
            "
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
            ",
        )
        .map_err(|e| format!("Falha ao inicializar schema SQLite: {e}"))?;

        crate::tests_api::init_tests_schema(conn)?;
        crate::manager_api::init_manager_schema(conn)?;
        crate::auth::init_auth_and_migrate_schema(conn)?;
        crate::turso_sync::init_sync_infra(conn)?;
        Ok(())
    }

    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Falha ao criar diretório do SQLite: {e}"))?;
        }

        let conn = Connection::open(path)
            .map_err(|e| format!("Falha ao abrir banco SQLite em {}: {e}", path.display()))?;

        Self::configure_and_migrate(&conn)?;

        Ok(Self {
            conn: Mutex::new(conn),
            path: path.to_path_buf(),
        })
    }

    pub fn lock_conn(&self) -> Result<std::sync::MutexGuard<'_, Connection>, String> {
        self.conn.lock().map_err(|e| e.to_string())
    }

    pub fn path_string(&self) -> String {
        self.path.to_string_lossy().to_string()
    }

    fn row_to_plugin(row: &rusqlite::Row<'_>) -> rusqlite::Result<PluginRecord> {
        Ok(PluginRecord {
            id: row.get(0)?,
            name: row.get(1)?,
            description: row.get(2)?,
            version: row.get(3)?,
            tested_for_version: row.get(4)?,
            category: row.get(5)?,
            icon: row.get(6)?,
            accent: row.get(7)?,
            kind: row.get(8)?,
            entry_url: row.get(9)?,
            owner_user_id: row.get(10)?,
            enabled: row.get::<_, i64>(11)? != 0,
            pinned: row.get::<_, i64>(12)? != 0,
            sort_order: row.get(13)?,
            open_count: row.get(14)?,
            last_opened_at: row.get(15)?,
            created_at: row.get(16)?,
            updated_at: row.get(17)?,
        })
    }

    pub fn list_plugins(&self, user_id: &str) -> Result<Vec<PluginRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT p.id, p.name, p.description, p.version, p.tested_for_version,
                        p.category, p.icon, p.accent, p.kind, p.entry_url, p.owner_user_id,
                        COALESCE(upp.enabled, p.enabled) AS enabled,
                        COALESCE(upp.pinned, p.pinned) AS pinned,
                        p.sort_order,
                        COALESCE(upp.open_count, 0) AS open_count,
                        upp.last_opened_at AS last_opened_at,
                        p.created_at, p.updated_at
                 FROM plugins p
                 LEFT JOIN user_plugin_prefs upp
                   ON upp.plugin_id = p.id AND upp.user_id = ?1
                 WHERE p.owner_user_id IS NULL OR p.owner_user_id = ?1
                 ORDER BY pinned DESC, p.sort_order ASC, p.name ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![user_id], Self::row_to_plugin)
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        Ok(items)
    }

    pub fn count_all_plugins(&self) -> Result<i64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row("SELECT COUNT(*) FROM plugins", [], |r| r.get(0))
            .map_err(|e| e.to_string())
    }

    pub fn get_plugin(&self, id: &str, user_id: &str) -> Result<Option<PluginRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT p.id, p.name, p.description, p.version, p.tested_for_version,
                    p.category, p.icon, p.accent, p.kind, p.entry_url, p.owner_user_id,
                    COALESCE(upp.enabled, p.enabled) AS enabled,
                    COALESCE(upp.pinned, p.pinned) AS pinned,
                    p.sort_order,
                    COALESCE(upp.open_count, 0) AS open_count,
                    upp.last_opened_at AS last_opened_at,
                    p.created_at, p.updated_at
             FROM plugins p
             LEFT JOIN user_plugin_prefs upp
               ON upp.plugin_id = p.id AND upp.user_id = ?1
             WHERE p.id = ?2 AND (p.owner_user_id IS NULL OR p.owner_user_id = ?1)",
            params![user_id, id],
            Self::row_to_plugin,
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn sync_builtin_plugins(
        &self,
        user_id: &str,
        plugins: Vec<SyncPluginInput>,
    ) -> Result<Vec<PluginRecord>, String> {
        let now = Utc::now().to_rfc3339();
        {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            for p in plugins {
                let pinned_val = if p.pinned.unwrap_or(false) { 1 } else { 0 };
                conn.execute(
                    "INSERT INTO plugins (
                        id, name, description, version, tested_for_version, category, icon, accent, kind,
                        entry_url, owner_user_id, enabled, pinned, sort_order, open_count, last_opened_at,
                        created_at, updated_at
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'builtin', NULL, NULL, 1, ?9, ?10, 0, NULL, ?11, ?11)
                     ON CONFLICT(id) DO UPDATE SET
                        name = excluded.name,
                        description = excluded.description,
                        version = excluded.version,
                        tested_for_version = COALESCE(excluded.tested_for_version, plugins.tested_for_version),
                        category = excluded.category,
                        icon = excluded.icon,
                        accent = excluded.accent,
                        kind = 'builtin',
                        updated_at = excluded.updated_at",
                    params![
                        p.id,
                        p.name,
                        p.description,
                        p.version,
                        p.tested_for_version,
                        p.category,
                        p.icon,
                        p.accent,
                        pinned_val,
                        p.sort_order.unwrap_or(100),
                        now
                    ],
                )
                .map_err(|e| e.to_string())?;

                conn.execute(
                    "INSERT OR IGNORE INTO user_plugin_prefs (
                        user_id, plugin_id, enabled, pinned, open_count, last_opened_at
                     ) VALUES (?1, ?2, 1, ?3, 0, NULL)",
                    params![user_id, p.id, pinned_val],
                )
                .map_err(|e| e.to_string())?;
            }
        }
        self.list_plugins(user_id)
    }

    pub fn create_plugin(
        &self,
        user_id: &str,
        input: CreatePluginInput,
    ) -> Result<PluginRecord, String> {
        let clean_id = input.id.trim().to_lowercase();
        if clean_id.is_empty() {
            return Err("ID do plugin é obrigatório".to_string());
        }
        let now = Utc::now().to_rfc3339();
        let kind = match input.kind.as_deref() {
            Some("external") => "external",
            Some("planned") => "planned",
            _ => "external",
        };
        let pinned_val = if input.pinned.unwrap_or(false) { 1 } else { 0 };

        {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            conn.execute(
                "INSERT INTO plugins (
                    id, name, description, version, tested_for_version, category, icon, accent, kind,
                    entry_url, owner_user_id, enabled, pinned, sort_order, open_count, last_opened_at,
                    created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, ?12, 200, 0, NULL, ?13, ?13)",
                params![
                    clean_id,
                    input.name.trim(),
                    input.description.unwrap_or_default().trim().to_string(),
                    input.version.unwrap_or_else(|| "1.0.0".to_string()),
                    input.tested_for_version.map(|s| s.trim().to_string()),
                    input.category.unwrap_or_else(|| "Personalizado".to_string()),
                    input.icon.unwrap_or_else(|| "puzzle".to_string()),
                    input.accent.unwrap_or_else(|| "blue".to_string()),
                    kind,
                    input.entry_url,
                    user_id,
                    pinned_val,
                    now
                ],
            )
            .map_err(|e| format!("Não foi possível cadastrar o plugin: {e}"))?;

            conn.execute(
                "INSERT OR REPLACE INTO user_plugin_prefs (
                    user_id, plugin_id, enabled, pinned, open_count, last_opened_at
                 ) VALUES (?1, ?2, 1, ?3, 0, NULL)",
                params![user_id, clean_id, pinned_val],
            )
            .map_err(|e| e.to_string())?;
        }

        self.get_plugin(&clean_id, user_id)?
            .ok_or_else(|| "Plugin criado mas não encontrado".to_string())
    }

    pub fn update_plugin(
        &self,
        id: &str,
        user_id: &str,
        patch: UpdatePluginInput,
    ) -> Result<Option<PluginRecord>, String> {
        let existing = match self.get_plugin(id, user_id)? {
            Some(p) => p,
            None => return Ok(None),
        };
        let now = Utc::now().to_rfc3339();

        let next_enabled = if patch.enabled.unwrap_or(existing.enabled) { 1 } else { 0 };
        let next_pinned = if patch.pinned.unwrap_or(existing.pinned) { 1 } else { 0 };

        {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            conn.execute(
                "INSERT INTO user_plugin_prefs (
                    user_id, plugin_id, enabled, pinned, open_count, last_opened_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(user_id, plugin_id) DO UPDATE SET
                    enabled = excluded.enabled,
                    pinned = excluded.pinned",
                params![
                    user_id,
                    id,
                    next_enabled,
                    next_pinned,
                    existing.open_count,
                    existing.last_opened_at
                ],
            )
            .map_err(|e| e.to_string())?;

            if existing.owner_user_id.as_deref() == Some(user_id) {
                let name = patch.name.unwrap_or(existing.name);
                let description = patch.description.unwrap_or(existing.description);
                let version = patch.version.unwrap_or(existing.version);
                let tested_for_version = patch.tested_for_version.or(existing.tested_for_version);
                let category = patch.category.unwrap_or(existing.category);
                let icon = patch.icon.unwrap_or(existing.icon);
                let accent = patch.accent.unwrap_or(existing.accent);
                let entry_url = patch.entry_url.or(existing.entry_url);
                let sort_order = patch.sort_order.unwrap_or(existing.sort_order);

                conn.execute(
                    "UPDATE plugins
                     SET name = ?1, description = ?2, version = ?3, tested_for_version = ?4,
                         category = ?5, icon = ?6, accent = ?7, entry_url = ?8,
                         sort_order = ?9, updated_at = ?10
                     WHERE id = ?11 AND owner_user_id = ?12",
                    params![
                        name,
                        description,
                        version,
                        tested_for_version,
                        category,
                        icon,
                        accent,
                        entry_url,
                        sort_order,
                        now,
                        id,
                        user_id
                    ],
                )
                .map_err(|e| e.to_string())?;
            }
        }

        self.get_plugin(id, user_id)
    }

    pub fn record_plugin_open(
        &self,
        id: &str,
        user_id: &str,
    ) -> Result<Option<PluginRecord>, String> {
        let existing = match self.get_plugin(id, user_id)? {
            Some(p) => p,
            None => return Ok(None),
        };
        let now = Utc::now().to_rfc3339();
        {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            conn.execute(
                "INSERT INTO user_plugin_prefs (
                    user_id, plugin_id, enabled, pinned, open_count, last_opened_at
                 ) VALUES (?1, ?2, ?3, ?4, 1, ?5)
                 ON CONFLICT(user_id, plugin_id) DO UPDATE SET
                    open_count = user_plugin_prefs.open_count + 1,
                    last_opened_at = excluded.last_opened_at",
                params![
                    user_id,
                    id,
                    if existing.enabled { 1 } else { 0 },
                    if existing.pinned { 1 } else { 0 },
                    now
                ],
            )
            .map_err(|e| e.to_string())?;
        }
        self.get_plugin(id, user_id)
    }

    pub fn delete_plugin(&self, id: &str, user_id: &str) -> Result<Result<bool, &'static str>, String> {
        let existing = match self.get_plugin(id, user_id)? {
            Some(p) => p,
            None => return Ok(Ok(false)),
        };
        if existing.owner_user_id.as_deref() != Some(user_id) {
            return Ok(Err("Apenas plugins personalizados da sua conta podem ser removidos"));
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let changed = conn
            .execute(
                "DELETE FROM plugins WHERE id = ?1 AND owner_user_id = ?2",
                params![id, user_id],
            )
            .map_err(|e| e.to_string())?;
        Ok(Ok(changed > 0))
    }

    pub fn list_plugin_kv(&self, plugin_id: &str, user_id: &str) -> Result<Vec<KvItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT plugin_id, key, value_json, updated_at
                 FROM plugin_kv
                 WHERE plugin_id = ?1 AND user_id = ?2
                 ORDER BY updated_at DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![plugin_id, user_id], |row| {
                let raw: String = row.get(2)?;
                let parsed = serde_json::from_str::<Value>(&raw).unwrap_or(Value::String(raw));
                Ok(KvItem {
                    plugin_id: row.get(0)?,
                    key: row.get(1)?,
                    value: parsed,
                    updated_at: row.get(3)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        Ok(items)
    }

    pub fn put_plugin_kv(
        &self,
        plugin_id: &str,
        user_id: &str,
        key: &str,
        value: Value,
    ) -> Result<KvItem, String> {
        let now = Utc::now().to_rfc3339();
        let serialized = serde_json::to_string(&value).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO plugin_kv (plugin_id, user_id, key, value_json, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(plugin_id, user_id, key) DO UPDATE SET
                value_json = excluded.value_json,
                updated_at = excluded.updated_at",
            params![plugin_id, user_id, key, serialized, now],
        )
        .map_err(|e| e.to_string())?;

        Ok(KvItem {
            plugin_id: plugin_id.to_string(),
            key: key.to_string(),
            value,
            updated_at: now,
        })
    }

    pub fn delete_plugin_kv(
        &self,
        plugin_id: &str,
        user_id: &str,
        key: &str,
    ) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let changed = conn
            .execute(
                "DELETE FROM plugin_kv WHERE plugin_id = ?1 AND user_id = ?2 AND key = ?3",
                params![plugin_id, user_id, key],
            )
            .map_err(|e| e.to_string())?;
        Ok(changed > 0)
    }

    pub fn get_settings(&self, user_id: &str) -> Result<Map<String, Value>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT key, value_json FROM user_settings WHERE user_id = ?1 ORDER BY key ASC")
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![user_id], |row| {
                let k: String = row.get(0)?;
                let raw: String = row.get(1)?;
                let v = serde_json::from_str::<Value>(&raw).unwrap_or(Value::String(raw));
                Ok((k, v))
            })
            .map_err(|e| e.to_string())?;

        let mut map = Map::new();
        for row in rows {
            let (k, v) = row.map_err(|e| e.to_string())?;
            map.insert(k, v);
        }
        Ok(map)
    }

    pub fn put_setting(&self, user_id: &str, key: &str, value: Value) -> Result<(), String> {
        let now = Utc::now().to_rfc3339();
        let serialized = serde_json::to_string(&value).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO user_settings (user_id, key, value_json, updated_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(user_id, key) DO UPDATE SET
                value_json = excluded.value_json,
                updated_at = excluded.updated_at",
            params![user_id, key, serialized, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn is_hidden_table(name: &str) -> bool {
        matches!(name, "users" | "sessions" | "app_settings")
    }

    pub fn list_tables(&self, user_id: Option<&str>) -> Result<Vec<TableSummary>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT name FROM sqlite_master
                 WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
                 ORDER BY name ASC",
            )
            .map_err(|e| e.to_string())?;

        let table_names: Vec<String> = stmt
            .query_map([], |row| row.get(0))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;

        let mut summaries = Vec::new();
        for name in table_names {
            if Self::is_hidden_table(&name) {
                continue;
            }
            let escaped = name.replace('"', "\"\"");
            let cols = crate::auth::get_table_columns(&conn, &name);
            let row_count: i64 = if let Some(uid) = user_id {
                if cols.iter().any(|c| c == "user_id") {
                    let sql = format!("SELECT COUNT(*) FROM \"{escaped}\" WHERE user_id = ?1");
                    conn.query_row(&sql, params![uid], |r| r.get(0))
                        .map_err(|e| e.to_string())?
                } else {
                    let sql = format!("SELECT COUNT(*) FROM \"{escaped}\"");
                    conn.query_row(&sql, [], |r| r.get(0))
                        .map_err(|e| e.to_string())?
                }
            } else {
                let sql = format!("SELECT COUNT(*) FROM \"{escaped}\"");
                conn.query_row(&sql, [], |r| r.get(0))
                    .map_err(|e| e.to_string())?
            };
            summaries.push(TableSummary { name, row_count });
        }
        Ok(summaries)
    }

    pub fn query_table(
        &self,
        table: &str,
        limit: i64,
        user_id: &str,
    ) -> Result<Result<Option<TableRowsResponse>, &'static str>, String> {
        if Self::is_hidden_table(table) {
            return Ok(Err("Tabela protegida"));
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let exists: Option<String> = conn
            .query_row(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?1 AND name NOT LIKE 'sqlite_%'",
                params![table],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let valid_name = match exists {
            Some(n) => n,
            None => return Ok(Ok(None)),
        };

        let clamped_limit = limit.clamp(1, 200);
        let escaped = valid_name.replace('"', "\"\"");
        let cols = crate::auth::get_table_columns(&conn, &valid_name);
        let has_user_id = cols.iter().any(|c| c == "user_id");
        let sql = if has_user_id {
            format!("SELECT * FROM \"{escaped}\" WHERE user_id = ?1 LIMIT {clamped_limit}")
        } else {
            format!("SELECT * FROM \"{escaped}\" LIMIT {clamped_limit}")
        };
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let columns: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
        let col_count = columns.len();

        let map_row = |row: &rusqlite::Row<'_>| -> rusqlite::Result<Map<String, Value>> {
            let mut obj = Map::new();
            for idx in 0..col_count {
                let val = match row.get_ref(idx)? {
                    ValueRef::Null => Value::Null,
                    ValueRef::Integer(i) => Value::from(i),
                    ValueRef::Real(f) => Value::from(f),
                    ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).to_string()),
                    ValueRef::Blob(b) => Value::String(format!("<BLOB {} bytes>", b.len())),
                };
                obj.insert(columns[idx].clone(), val);
            }
            Ok(obj)
        };

        let mut rows = Vec::new();
        if has_user_id {
            let rows_iter = stmt
                .query_map(params![user_id], map_row)
                .map_err(|e| e.to_string())?;
            for r in rows_iter {
                rows.push(r.map_err(|e| e.to_string())?);
            }
        } else {
            let rows_iter = stmt.query_map([], map_row).map_err(|e| e.to_string())?;
            for r in rows_iter {
                rows.push(r.map_err(|e| e.to_string())?);
            }
        }

        Ok(Ok(Some(TableRowsResponse {
            table: valid_name,
            columns,
            rows,
        })))
    }

    pub fn backups_dir(&self) -> PathBuf {
        self.path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("backups")
    }

    fn sanitize_reason(reason: &str) -> String {
        let cleaned: String = reason
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                    c
                } else {
                    '-'
                }
            })
            .collect();
        let trimmed = cleaned.trim_matches('-');
        if trimmed.is_empty() {
            "manual".to_string()
        } else {
            trimmed.to_string()
        }
    }

    fn parse_backup_reason(file_name: &str) -> String {
        // Format: prometheus-backup-YYYYMMDD-HHMMSS-<reason>.db
        let stem = file_name.strip_suffix(".db").unwrap_or(file_name);
        if let Some(rest) = stem.strip_prefix("prometheus-backup-") {
            // Skip YYYYMMDD-HHMMSS- (16 chars)
            if rest.len() > 16 {
                return rest[16..].to_string();
            }
        }
        "backup".to_string()
    }

    fn create_backup_locked(
        conn: &Connection,
        db_path: &Path,
        backups_dir: &Path,
        reason: &str,
    ) -> Result<Option<DbBackupInfo>, String> {
        let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
        if !db_path.exists() {
            return Ok(None);
        }
        let meta = std::fs::metadata(db_path)
            .map_err(|e| format!("Falha ao ler metadados do SQLite atual: {e}"))?;
        if meta.len() == 0 {
            return Ok(None);
        }

        std::fs::create_dir_all(backups_dir)
            .map_err(|e| format!("Falha ao criar pasta de backups: {e}"))?;

        let now = Utc::now();
        let safe_reason = Self::sanitize_reason(reason);
        let name = format!(
            "prometheus-backup-{}-{}.db",
            now.format("%Y%m%d-%H%M%S"),
            safe_reason
        );
        let backup_path = backups_dir.join(&name);

        std::fs::copy(db_path, &backup_path)
            .map_err(|e| format!("Falha ao copiar backup do SQLite: {e}"))?;

        let backup_meta = std::fs::metadata(&backup_path).ok();
        Ok(Some(DbBackupInfo {
            name,
            path: backup_path.to_string_lossy().to_string(),
            size_bytes: backup_meta.map(|m| m.len()).unwrap_or(meta.len()),
            created_at: now.to_rfc3339(),
            reason: safe_reason,
        }))
    }

    pub fn create_backup(&self, reason: &str) -> Result<Option<DbBackupInfo>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let backups_dir = self.backups_dir();
        Self::create_backup_locked(&conn, &self.path, &backups_dir, reason)
    }

    pub fn import_database_bytes(
        &self,
        bytes: &[u8],
        reason: &str,
    ) -> Result<Option<DbBackupInfo>, String> {
        const SQLITE_MAGIC: &[u8; 16] = b"SQLite format 3\0";
        if bytes.len() < 16 || &bytes[..16] != SQLITE_MAGIC {
            return Err(
                "Arquivo inválido: selecione um banco de dados SQLite (.db) válido.".to_string(),
            );
        }

        let backups_dir = self.backups_dir();
        std::fs::create_dir_all(&backups_dir)
            .map_err(|e| format!("Falha ao preparar diretório de backups: {e}"))?;

        let tmp_path = backups_dir.join(format!(".import-tmp-{}.db", Utc::now().timestamp_millis()));
        std::fs::write(&tmp_path, bytes)
            .map_err(|e| format!("Falha ao gravar arquivo temporário: {e}"))?;

        // Valida integridade e aplica migrações antes de substituir o banco ativo
        let validation_res = (|| -> Result<(), String> {
            let tmp_conn = Connection::open(&tmp_path)
                .map_err(|e| format!("Não foi possível abrir o .db importado: {e}"))?;
            let integrity: String = tmp_conn
                .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
                .map_err(|e| format!("Falha ao verificar integridade do .db: {e}"))?;
            if integrity.to_lowercase() != "ok" {
                return Err(format!("Banco SQLite corrompido: {integrity}"));
            }
            Self::configure_and_migrate(&tmp_conn)?;
            let _ = tmp_conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
            Ok(())
        })();

        if let Err(err) = validation_res {
            let _ = std::fs::remove_file(&tmp_path);
            return Err(err);
        }

        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let backup_info = Self::create_backup_locked(&conn, &self.path, &backups_dir, reason)?;

        // Fecha conexão temporária substituindo pela dummy em memória antes de mover o arquivo
        if let Ok(mem_conn) = Connection::open_in_memory() {
            *conn = mem_conn;
        }

        let wal_path = PathBuf::from(format!("{}-wal", self.path.display()));
        let shm_path = PathBuf::from(format!("{}-shm", self.path.display()));
        let _ = std::fs::remove_file(&wal_path);
        let _ = std::fs::remove_file(&shm_path);

        if let Err(err) = std::fs::copy(&tmp_path, &self.path) {
            let _ = std::fs::remove_file(&tmp_path);
            if let Ok(reopened) = Connection::open(&self.path) {
                let _ = Self::configure_and_migrate(&reopened);
                *conn = reopened;
            }
            return Err(format!("Falha ao substituir banco SQLite ativo: {err}"));
        }
        let _ = std::fs::remove_file(&tmp_path);

        let new_conn = Connection::open(&self.path)
            .map_err(|e| format!("Falha ao reabrir banco SQLite importado: {e}"))?;
        Self::configure_and_migrate(&new_conn)?;
        *conn = new_conn;

        Ok(backup_info)
    }

    pub fn list_backups(&self) -> Result<Vec<DbBackupInfo>, String> {
        let backups_dir = self.backups_dir();
        if !backups_dir.exists() {
            return Ok(Vec::new());
        }

        let entries = std::fs::read_dir(&backups_dir)
            .map_err(|e| format!("Falha ao listar backups: {e}"))?;

        let mut backups = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(name) = path.file_name().and_then(|n| n.to_str()).map(str::to_string) else {
                continue;
            };
            if name.starts_with('.') || !name.ends_with(".db") {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let created_at = meta
                .modified()
                .ok()
                .map(|t| chrono::DateTime::<Utc>::from(t).to_rfc3339())
                .unwrap_or_else(|| Utc::now().to_rfc3339());

            backups.push(DbBackupInfo {
                reason: Self::parse_backup_reason(&name),
                name,
                path: path.to_string_lossy().to_string(),
                size_bytes: meta.len(),
                created_at,
            });
        }

        backups.sort_by(|a, b| b.name.cmp(&a.name));
        Ok(backups)
    }

    pub fn restore_backup(&self, name: &str) -> Result<Option<DbBackupInfo>, String> {
        if name.contains('/') || name.contains('\\') || name.contains("..") || !name.ends_with(".db")
        {
            return Err("Nome de backup inválido.".to_string());
        }
        let backup_path = self.backups_dir().join(name);
        if !backup_path.is_file() {
            return Err("Arquivo de backup não encontrado.".to_string());
        }
        let bytes = std::fs::read(&backup_path)
            .map_err(|e| format!("Falha ao ler backup '{name}': {e}"))?;
        self.import_database_bytes(&bytes, "before-restore")
    }
}
