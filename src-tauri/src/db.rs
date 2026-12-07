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
    pub category: String,
    pub icon: String,
    pub accent: String,
    pub kind: String,
    pub entry_url: Option<String>,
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

pub struct Database {
    conn: Mutex<Connection>,
    path: PathBuf,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Falha ao criar diretório do SQLite: {e}"))?;
        }

        let conn = Connection::open(path)
            .map_err(|e| format!("Falha ao abrir banco SQLite em {}: {e}", path.display()))?;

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

        crate::tests_api::init_tests_schema(&conn)?;
        crate::manager_api::init_manager_schema(&conn)?;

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
            category: row.get(4)?,
            icon: row.get(5)?,
            accent: row.get(6)?,
            kind: row.get(7)?,
            entry_url: row.get(8)?,
            enabled: row.get::<_, i64>(9)? != 0,
            pinned: row.get::<_, i64>(10)? != 0,
            sort_order: row.get(11)?,
            open_count: row.get(12)?,
            last_opened_at: row.get(13)?,
            created_at: row.get(14)?,
            updated_at: row.get(15)?,
        })
    }

    pub fn list_plugins(&self) -> Result<Vec<PluginRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, name, description, version, category, icon, accent, kind, entry_url,
                        enabled, pinned, sort_order, open_count, last_opened_at, created_at, updated_at
                 FROM plugins
                 ORDER BY pinned DESC, sort_order ASC, name ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], Self::row_to_plugin)
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        Ok(items)
    }

    pub fn get_plugin(&self, id: &str) -> Result<Option<PluginRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, name, description, version, category, icon, accent, kind, entry_url,
                    enabled, pinned, sort_order, open_count, last_opened_at, created_at, updated_at
             FROM plugins WHERE id = ?1",
            params![id],
            Self::row_to_plugin,
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn sync_builtin_plugins(&self, plugins: Vec<SyncPluginInput>) -> Result<Vec<PluginRecord>, String> {
        let now = Utc::now().to_rfc3339();
        {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            for p in plugins {
                conn.execute(
                    "INSERT INTO plugins (
                        id, name, description, version, category, icon, accent, kind,
                        entry_url, enabled, pinned, sort_order, open_count, last_opened_at,
                        created_at, updated_at
                     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'builtin', NULL, 1, ?8, ?9, 0, NULL, ?10, ?10)
                     ON CONFLICT(id) DO UPDATE SET
                        name = excluded.name,
                        description = excluded.description,
                        version = excluded.version,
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
                        p.category,
                        p.icon,
                        p.accent,
                        if p.pinned.unwrap_or(false) { 1 } else { 0 },
                        p.sort_order.unwrap_or(100),
                        now
                    ],
                )
                .map_err(|e| e.to_string())?;
            }
        }
        self.list_plugins()
    }

    pub fn create_plugin(&self, input: CreatePluginInput) -> Result<PluginRecord, String> {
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

        {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            conn.execute(
                "INSERT INTO plugins (
                    id, name, description, version, category, icon, accent, kind,
                    entry_url, enabled, pinned, sort_order, open_count, last_opened_at,
                    created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1, ?10, 200, 0, NULL, ?11, ?11)",
                params![
                    clean_id,
                    input.name.trim(),
                    input.description.unwrap_or_default().trim().to_string(),
                    input.version.unwrap_or_else(|| "1.0.0".to_string()),
                    input.category.unwrap_or_else(|| "Personalizado".to_string()),
                    input.icon.unwrap_or_else(|| "puzzle".to_string()),
                    input.accent.unwrap_or_else(|| "blue".to_string()),
                    kind,
                    input.entry_url,
                    if input.pinned.unwrap_or(false) { 1 } else { 0 },
                    now
                ],
            )
            .map_err(|e| format!("Não foi possível cadastrar o plugin: {e}"))?;
        }

        self.get_plugin(&clean_id)?
            .ok_or_else(|| "Plugin criado mas não encontrado".to_string())
    }

    pub fn update_plugin(&self, id: &str, patch: UpdatePluginInput) -> Result<Option<PluginRecord>, String> {
        let existing = match self.get_plugin(id)? {
            Some(p) => p,
            None => return Ok(None),
        };
        let now = Utc::now().to_rfc3339();

        let name = patch.name.unwrap_or(existing.name);
        let description = patch.description.unwrap_or(existing.description);
        let version = patch.version.unwrap_or(existing.version);
        let category = patch.category.unwrap_or(existing.category);
        let icon = patch.icon.unwrap_or(existing.icon);
        let accent = patch.accent.unwrap_or(existing.accent);
        let entry_url = patch.entry_url.or(existing.entry_url);
        let enabled = patch.enabled.unwrap_or(existing.enabled);
        let pinned = patch.pinned.unwrap_or(existing.pinned);
        let sort_order = patch.sort_order.unwrap_or(existing.sort_order);

        {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            conn.execute(
                "UPDATE plugins
                 SET name = ?1, description = ?2, version = ?3, category = ?4,
                     icon = ?5, accent = ?6, entry_url = ?7, enabled = ?8,
                     pinned = ?9, sort_order = ?10, updated_at = ?11
                 WHERE id = ?12",
                params![
                    name,
                    description,
                    version,
                    category,
                    icon,
                    accent,
                    entry_url,
                    if enabled { 1 } else { 0 },
                    if pinned { 1 } else { 0 },
                    sort_order,
                    now,
                    id
                ],
            )
            .map_err(|e| e.to_string())?;
        }

        self.get_plugin(id)
    }

    pub fn record_plugin_open(&self, id: &str) -> Result<Option<PluginRecord>, String> {
        let now = Utc::now().to_rfc3339();
        {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            let changed = conn
                .execute(
                    "UPDATE plugins
                     SET open_count = open_count + 1, last_opened_at = ?1, updated_at = ?1
                     WHERE id = ?2",
                    params![now, id],
                )
                .map_err(|e| e.to_string())?;
            if changed == 0 {
                return Ok(None);
            }
        }
        self.get_plugin(id)
    }

    pub fn delete_plugin(&self, id: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let changed = conn
            .execute("DELETE FROM plugins WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(changed > 0)
    }

    pub fn list_plugin_kv(&self, plugin_id: &str) -> Result<Vec<KvItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT plugin_id, key, value_json, updated_at
                 FROM plugin_kv
                 WHERE plugin_id = ?1
                 ORDER BY updated_at DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![plugin_id], |row| {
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

    pub fn put_plugin_kv(&self, plugin_id: &str, key: &str, value: Value) -> Result<KvItem, String> {
        let now = Utc::now().to_rfc3339();
        let serialized = serde_json::to_string(&value).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO plugin_kv (plugin_id, key, value_json, updated_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(plugin_id, key) DO UPDATE SET
                value_json = excluded.value_json,
                updated_at = excluded.updated_at",
            params![plugin_id, key, serialized, now],
        )
        .map_err(|e| e.to_string())?;

        Ok(KvItem {
            plugin_id: plugin_id.to_string(),
            key: key.to_string(),
            value,
            updated_at: now,
        })
    }

    pub fn delete_plugin_kv(&self, plugin_id: &str, key: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let changed = conn
            .execute(
                "DELETE FROM plugin_kv WHERE plugin_id = ?1 AND key = ?2",
                params![plugin_id, key],
            )
            .map_err(|e| e.to_string())?;
        Ok(changed > 0)
    }

    pub fn get_settings(&self) -> Result<Map<String, Value>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT key, value_json FROM app_settings ORDER BY key ASC")
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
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

    pub fn put_setting(&self, key: &str, value: Value) -> Result<(), String> {
        let now = Utc::now().to_rfc3339();
        let serialized = serde_json::to_string(&value).map_err(|e| e.to_string())?;
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO app_settings (key, value_json, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET
                value_json = excluded.value_json,
                updated_at = excluded.updated_at",
            params![key, serialized, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_tables(&self) -> Result<Vec<TableSummary>, String> {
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
            let sql = format!("SELECT COUNT(*) FROM \"{}\"", name.replace('"', "\"\""));
            let row_count: i64 = conn
                .query_row(&sql, [], |r| r.get(0))
                .map_err(|e| e.to_string())?;
            summaries.push(TableSummary { name, row_count });
        }
        Ok(summaries)
    }

    pub fn query_table(&self, table: &str, limit: i64) -> Result<Option<TableRowsResponse>, String> {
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
            None => return Ok(None),
        };

        let clamped_limit = limit.clamp(1, 200);
        let sql = format!(
            "SELECT * FROM \"{}\" LIMIT {}",
            valid_name.replace('"', "\"\""),
            clamped_limit
        );
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let columns: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
        let col_count = columns.len();

        let rows_iter = stmt
            .query_map([], |row| {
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
            })
            .map_err(|e| e.to_string())?;

        let mut rows = Vec::new();
        for r in rows_iter {
            rows.push(r.map_err(|e| e.to_string())?);
        }

        Ok(Some(TableRowsResponse {
            table: valid_name,
            columns,
            rows,
        }))
    }
}
