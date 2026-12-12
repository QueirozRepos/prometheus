use crate::db::Database;
use chrono::Utc;
use rusqlite::{params, types::ValueRef, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::Instant;

/// Ordered list of all application tables in foreign-key parent-before-child order.
pub const SYNC_TABLES: &[(&str, &[&str])] = &[
    ("users", &["id"]),
    ("plugins", &["id"]),
    ("app_settings", &["key"]),
    ("sessions", &["token"]),
    ("user_plugin_prefs", &["user_id", "plugin_id"]),
    ("user_settings", &["user_id", "key"]),
    ("plugin_kv", &["user_id", "plugin_id", "key"]),
    ("test_projects", &["id"]),
    ("api_credentials", &["id"]),
    ("test_environments", &["id"]),
    ("test_modules", &["id"]),
    ("test_module_endpoints", &["id"]),
    ("test_runs", &["id"]),
    ("tasks", &["id"]),
    ("checklist_templates", &["id"]),
    ("checklist_template_items", &["id"]),
    ("task_checklist_items", &["id"]),
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TursoConfig {
    pub enabled: bool,
    pub url: String,
    pub auth_token: String,
    pub last_sync_at: Option<String>,
    pub last_error: Option<String>,
    pub online: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TursoPublicConfig {
    pub enabled: bool,
    pub url: String,
    pub has_token: bool,
    pub token_preview: String,
    pub pending_count: i64,
    pub last_sync_at: Option<String>,
    pub last_error: Option<String>,
    pub online: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub pushed: usize,
    pub pulled: usize,
    pub seeded: usize,
    pub pending_count: i64,
    pub last_sync_at: String,
    pub online: bool,
}

#[derive(Debug, Clone)]
struct OutboxEntry {
    id: i64,
    table_name: String,
    pk_json: String,
    op: String,
}

pub fn normalize_turso_http_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("URL do Turso não informada.".to_string());
    }
    let http_url = if let Some(rest) = trimmed.strip_prefix("libsql://") {
        format!("https://{rest}")
    } else if let Some(rest) = trimmed.strip_prefix("wss://") {
        format!("https://{rest}")
    } else if let Some(rest) = trimmed.strip_prefix("ws://") {
        format!("http://{rest}")
    } else if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };

    Ok(format!("{http_url}/v2/pipeline"))
}

fn mask_token(token: &str) -> String {
    let t = token.trim();
    if t.is_empty() {
        return String::new();
    }
    if t.len() <= 10 {
        return "••••••••".to_string();
    }
    format!("{}••••{}", &t[..5], &t[t.len() - 4..])
}

/// Initializes `_sync_meta`, `_sync_outbox`, and SQLite triggers on all synced tables.
pub fn init_sync_infra(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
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
        ",
    )
    .map_err(|e| format!("Falha ao criar infraestrutura de sincronização: {e}"))?;

    install_triggers(conn)
}

fn build_pk_json_expr(pk_cols: &[&str], row_ref: &str) -> String {
    let mut parts = Vec::new();
    for col in pk_cols {
        parts.push(format!("'{col}', {row_ref}.{col}"));
    }
    format!("json_object({})", parts.join(", "))
}

fn install_triggers(conn: &Connection) -> Result<(), String> {
    let mut sql = String::new();

    for &(table, pk_cols) in SYNC_TABLES {
        // Check if table exists and has all PK columns (handles any partial state safely)
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
                params![table],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists == 0 {
            continue;
        }

        let new_pk = build_pk_json_expr(pk_cols, "NEW");
        let old_pk = build_pk_json_expr(pk_cols, "OLD");
        let extra_guard = if table == "app_settings" {
            " AND NEW.key NOT LIKE 'turso_%'"
        } else {
            ""
        };
        let extra_guard_old = if table == "app_settings" {
            " AND OLD.key NOT LIKE 'turso_%'"
        } else {
            ""
        };

        let suppress_cond =
            "COALESCE((SELECT value FROM _sync_meta WHERE key = 'suppress_triggers'), '0') != '1'";

        sql.push_str(&format!(
            "
            DROP TRIGGER IF EXISTS _sync_ai_{table};
            CREATE TRIGGER _sync_ai_{table} AFTER INSERT ON {table}
            WHEN {suppress_cond}{extra_guard}
            BEGIN
                INSERT INTO _sync_outbox (table_name, pk_json, op, created_at)
                VALUES ('{table}', {new_pk}, 'UPSERT', datetime('now'));
            END;

            DROP TRIGGER IF EXISTS _sync_au_{table};
            CREATE TRIGGER _sync_au_{table} AFTER UPDATE ON {table}
            WHEN {suppress_cond}{extra_guard}
            BEGIN
                INSERT INTO _sync_outbox (table_name, pk_json, op, created_at)
                VALUES ('{table}', {new_pk}, 'UPSERT', datetime('now'));
            END;

            DROP TRIGGER IF EXISTS _sync_ad_{table};
            CREATE TRIGGER _sync_ad_{table} AFTER DELETE ON {table}
            WHEN {suppress_cond}{extra_guard_old}
            BEGIN
                INSERT INTO _sync_outbox (table_name, pk_json, op, created_at)
                VALUES ('{table}', {old_pk}, 'DELETE', datetime('now'));
            END;
            "
        ));
    }

    conn.execute_batch(&sql)
        .map_err(|e| format!("Falha ao instalar triggers de sincronização: {e}"))
}

fn read_meta(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row(
        "SELECT value FROM _sync_meta WHERE key = ?1",
        params![key],
        |r| r.get(0),
    )
    .optional()
    .ok()
    .flatten()
}

fn write_meta(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO _sync_meta (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn load_config(db: &Database) -> Result<TursoConfig, String> {
    let conn = db.lock_conn()?;
    let enabled = read_meta(&conn, "turso_enabled").as_deref() == Some("1");
    let url = read_meta(&conn, "turso_url").unwrap_or_default();
    let auth_token = read_meta(&conn, "turso_token").unwrap_or_default();
    let last_sync_at = read_meta(&conn, "turso_last_sync_at").filter(|s| !s.is_empty());
    let last_error = read_meta(&conn, "turso_last_error").filter(|s| !s.is_empty());
    let online = read_meta(&conn, "turso_online").as_deref() == Some("1");

    Ok(TursoConfig {
        enabled,
        url,
        auth_token,
        last_sync_at,
        last_error,
        online,
    })
}

pub fn get_public_config(db: &Database) -> Result<TursoPublicConfig, String> {
    let cfg = load_config(db)?;
    let conn = db.lock_conn()?;
    let pending_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM _sync_outbox", [], |r| r.get(0))
        .unwrap_or(0);

    Ok(TursoPublicConfig {
        enabled: cfg.enabled,
        url: cfg.url,
        has_token: !cfg.auth_token.is_empty(),
        token_preview: mask_token(&cfg.auth_token),
        pending_count,
        last_sync_at: cfg.last_sync_at,
        last_error: cfg.last_error,
        online: cfg.online,
    })
}

pub fn save_config(
    db: &Database,
    enabled: bool,
    url: &str,
    auth_token: Option<&str>,
) -> Result<TursoConfig, String> {
    let conn = db.lock_conn()?;
    write_meta(&conn, "turso_enabled", if enabled { "1" } else { "0" })?;
    write_meta(&conn, "turso_url", url.trim())?;
    if let Some(tok) = auth_token {
        let trimmed = tok.trim();
        if !trimmed.is_empty() {
            write_meta(&conn, "turso_token", trimmed)?;
        }
    }
    if !enabled {
        write_meta(&conn, "turso_online", "0")?;
        write_meta(&conn, "turso_last_error", "")?;
    }
    drop(conn);
    load_config(db)
}

fn set_sync_status(db: &Database, online: bool, last_error: Option<&str>, mark_synced: bool) {
    if let Ok(conn) = db.lock_conn() {
        let _ = write_meta(&conn, "turso_online", if online { "1" } else { "0" });
        let _ = write_meta(&conn, "turso_last_error", last_error.unwrap_or(""));
        if mark_synced {
            let _ = write_meta(&conn, "turso_last_sync_at", &Utc::now().to_rfc3339());
        }
    }
}

fn json_to_hrana_arg(v: &Value) -> Value {
    match v {
        Value::Null => json!({ "type": "null" }),
        Value::Bool(b) => json!({ "type": "integer", "value": if *b { "1" } else { "0" } }),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                json!({ "type": "integer", "value": i.to_string() })
            } else if let Some(u) = n.as_u64() {
                json!({ "type": "integer", "value": u.to_string() })
            } else if let Some(f) = n.as_f64() {
                json!({ "type": "float", "value": f })
            } else {
                json!({ "type": "text", "value": n.to_string() })
            }
        }
        Value::String(s) => json!({ "type": "text", "value": s }),
        Value::Array(_) | Value::Object(_) => json!({ "type": "text", "value": v.to_string() }),
    }
}

fn sqlite_ref_to_json(val: ValueRef<'_>) -> Value {
    match val {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => json!(i),
        ValueRef::Real(f) => json!(f),
        ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).to_string()),
        ValueRef::Blob(b) => Value::String(String::from_utf8_lossy(b).to_string()),
    }
}

fn hrana_cell_to_rusqlite(cell: &Value) -> rusqlite::types::Value {
    let typ = cell.get("type").and_then(|v| v.as_str()).unwrap_or("null");
    match typ {
        "null" => rusqlite::types::Value::Null,
        "integer" => {
            let raw = cell.get("value").and_then(|v| v.as_str()).unwrap_or("0");
            let parsed = raw.parse::<i64>().unwrap_or(0);
            rusqlite::types::Value::Integer(parsed)
        }
        "float" => {
            let f = cell.get("value").and_then(|v| v.as_f64()).unwrap_or(0.0);
            rusqlite::types::Value::Real(f)
        }
        "text" => {
            let s = cell
                .get("value")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            rusqlite::types::Value::Text(s)
        }
        _ => rusqlite::types::Value::Null,
    }
}

#[derive(Debug, Clone)]
pub struct HranaResult {
    pub cols: Vec<String>,
    pub rows: Vec<Vec<Value>>,
}

async fn execute_turso_pipeline(
    client: &reqwest::Client,
    pipeline_url: &str,
    auth_token: &str,
    stmts: Vec<(String, Vec<Value>)>,
) -> Result<Vec<HranaResult>, String> {
    if stmts.is_empty() {
        return Ok(Vec::new());
    }

    let mut requests: Vec<Value> = stmts
        .into_iter()
        .map(|(sql, args)| {
            let hrana_args: Vec<Value> = args.iter().map(json_to_hrana_arg).collect();
            json!({
                "type": "execute",
                "stmt": {
                    "sql": sql,
                    "args": hrana_args
                }
            })
        })
        .collect();
    requests.push(json!({ "type": "close" }));

    let mut req = client
        .post(pipeline_url)
        .header("Content-Type", "application/json")
        .json(&json!({ "requests": requests }));

    if !auth_token.trim().is_empty() {
        req = req.header("Authorization", format!("Bearer {}", auth_token.trim()));
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Falha de conexão com Turso: {e}"))?;

    let status = resp.status();
    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("Resposta inválida do Turso (HTTP {status}): {e}"))?;

    if !status.is_success() {
        let msg = body
            .get("error")
            .and_then(|v| v.as_str())
            .or_else(|| body.get("message").and_then(|v| v.as_str()))
            .unwrap_or("Erro HTTP ao comunicar com Turso");
        return Err(format!("Turso HTTP {status}: {msg}"));
    }

    let results = body
        .get("results")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "Resposta do Turso sem campo 'results'.".to_string())?;

    let mut out = Vec::new();
    for item in results {
        let r_type = item.get("type").and_then(|v| v.as_str()).unwrap_or("");
        if r_type == "error" {
            let msg = item
                .pointer("/error/message")
                .and_then(|v| v.as_str())
                .unwrap_or("Erro desconhecido ao executar SQL no Turso");
            return Err(format!("Erro SQL no Turso: {msg}"));
        }
        if item.pointer("/response/type").and_then(|v| v.as_str()) == Some("execute") {
            let res_obj = item
                .pointer("/response/result")
                .cloned()
                .unwrap_or(Value::Null);
            let cols: Vec<String> = res_obj
                .get("cols")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .map(|c| {
                            c.get("name")
                                .and_then(|n| n.as_str())
                                .unwrap_or("")
                                .to_string()
                        })
                        .collect()
                })
                .unwrap_or_default();
            let rows: Vec<Vec<Value>> = res_obj
                .get("rows")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|r| r.as_array().cloned())
                        .collect()
                })
                .unwrap_or_default();
            out.push(HranaResult { cols, rows });
        }
    }

    Ok(out)
}

fn build_http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .user_agent("Prometheus-Turso-Sync")
        .build()
        .map_err(|e| format!("Erro ao criar cliente HTTP: {e}"))
}

pub async fn test_connection(url: &str, auth_token: &str) -> Result<u128, String> {
    let pipeline_url = normalize_turso_http_url(url)?;
    let client = build_http_client()?;
    let start = Instant::now();
    execute_turso_pipeline(
        &client,
        &pipeline_url,
        auth_token,
        vec![("SELECT 1 AS ok".to_string(), vec![])],
    )
    .await?;
    Ok(start.elapsed().as_millis())
}

#[derive(Debug, Clone)]
struct LocalColumnDef {
    name: String,
    col_type: String,
    notnull: bool,
    dflt_value: Option<String>,
}

/// Ensures every table, column, and index from local SQLite exists on Turso.
pub async fn ensure_turso_schema(
    db: &Database,
    client: &reqwest::Client,
    pipeline_url: &str,
    auth_token: &str,
) -> Result<(), String> {
    let (create_stmts, index_stmts, table_cols) = {
        let conn = db.lock_conn()?;
        let mut create_stmts: Vec<(String, String)> = Vec::new();
        let mut table_cols: HashMap<String, Vec<LocalColumnDef>> = HashMap::new();

        for &(table, _) in SYNC_TABLES {
            let ddl: Option<String> = conn
                .query_row(
                    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1",
                    params![table],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;

            if let Some(raw_ddl) = ddl {
                let if_not_exists = if raw_ddl.to_uppercase().contains("IF NOT EXISTS") {
                    raw_ddl
                } else {
                    raw_ddl.replacen("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1)
                };
                create_stmts.push((table.to_string(), if_not_exists));

                let mut stmt = conn
                    .prepare(&format!("PRAGMA table_info({table})"))
                    .map_err(|e| e.to_string())?;
                let cols = stmt
                    .query_map([], |r| {
                        Ok(LocalColumnDef {
                            name: r.get(1)?,
                            col_type: r.get::<_, String>(2).unwrap_or_else(|_| "TEXT".to_string()),
                            notnull: r.get::<_, i64>(3).unwrap_or(0) != 0,
                            dflt_value: r.get(4).ok(),
                        })
                    })
                    .map_err(|e| e.to_string())?
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|e| e.to_string())?;
                table_cols.insert(table.to_string(), cols);
            }
        }

        let mut idx_stmt = conn
            .prepare(
                "SELECT sql FROM sqlite_master
                 WHERE type = 'index' AND sql IS NOT NULL
                   AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'idx_sync_%'",
            )
            .map_err(|e| e.to_string())?;
        let index_stmts: Vec<String> = idx_stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .map(|raw| {
                if raw.to_uppercase().contains("IF NOT EXISTS") {
                    raw
                } else if raw.to_uppercase().starts_with("CREATE UNIQUE INDEX ") {
                    raw.replacen("CREATE UNIQUE INDEX ", "CREATE UNIQUE INDEX IF NOT EXISTS ", 1)
                } else {
                    raw.replacen("CREATE INDEX ", "CREATE INDEX IF NOT EXISTS ", 1)
                }
            })
            .collect();

        (create_stmts, index_stmts, table_cols)
    };

    // 1. Create missing tables on Turso
    let mut batch: Vec<(String, Vec<Value>)> = create_stmts
        .iter()
        .map(|(_, ddl)| (ddl.clone(), vec![]))
        .collect();
    if !batch.is_empty() {
        execute_turso_pipeline(client, pipeline_url, auth_token, batch).await?;
    }

    // 2. Check missing columns on Turso and run ALTER TABLE ADD COLUMN if needed
    let pragma_stmts: Vec<(String, Vec<Value>)> = create_stmts
        .iter()
        .map(|(t, _)| (format!("PRAGMA table_info({t})"), vec![]))
        .collect();
    let pragma_results =
        execute_turso_pipeline(client, pipeline_url, auth_token, pragma_stmts).await?;

    let mut alter_stmts: Vec<(String, Vec<Value>)> = Vec::new();
    for ((table, _), res) in create_stmts.iter().zip(pragma_results.iter()) {
        let remote_cols: HashSet<String> = res
            .rows
            .iter()
            .filter_map(|row| row.get(1).and_then(|c| c.get("value")).and_then(|v| v.as_str()))
            .map(|s| s.to_string())
            .collect();

        if let Some(local_cols) = table_cols.get(table) {
            for col in local_cols {
                if !remote_cols.contains(&col.name) {
                    let typ = if col.col_type.trim().is_empty() {
                        "TEXT"
                    } else {
                        col.col_type.as_str()
                    };
                    let mut alter = format!("ALTER TABLE {table} ADD COLUMN {} {typ}", col.name);
                    if let Some(ref dflt) = col.dflt_value {
                        alter.push_str(&format!(" DEFAULT {dflt}"));
                    } else if col.notnull {
                        if typ.to_uppercase().contains("INT") {
                            alter.push_str(" NOT NULL DEFAULT 0");
                        } else {
                            alter.push_str(" NOT NULL DEFAULT ''");
                        }
                    }
                    alter_stmts.push((alter, vec![]));
                }
            }
        }
    }

    if !alter_stmts.is_empty() {
        execute_turso_pipeline(client, pipeline_url, auth_token, alter_stmts).await?;
    }

    // 3. Create indexes
    batch = index_stmts.into_iter().map(|s| (s, vec![])).collect();
    if !batch.is_empty() {
        execute_turso_pipeline(client, pipeline_url, auth_token, batch).await?;
    }

    Ok(())
}

fn read_outbox_entries(db: &Database) -> Result<Vec<OutboxEntry>, String> {
    let conn = db.lock_conn()?;
    let mut stmt = conn
        .prepare("SELECT id, table_name, pk_json, op FROM _sync_outbox ORDER BY id ASC LIMIT 500")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(OutboxEntry {
                id: r.get(0)?,
                table_name: r.get(1)?,
                pk_json: r.get(2)?,
                op: r.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(rows)
}

fn read_row_by_pk(
    conn: &Connection,
    table: &str,
    pk_map: &Map<String, Value>,
) -> Result<Option<(Vec<String>, Vec<Value>)>, String> {
    let mut where_parts = Vec::new();
    let mut rusqlite_params: Vec<rusqlite::types::Value> = Vec::new();
    for (k, v) in pk_map {
        where_parts.push(format!("{k} = ?"));
        let rv = match v {
            Value::Null => rusqlite::types::Value::Null,
            Value::Bool(b) => rusqlite::types::Value::Integer(if *b { 1 } else { 0 }),
            Value::Number(n) => {
                if let Some(i) = n.as_i64() {
                    rusqlite::types::Value::Integer(i)
                } else if let Some(f) = n.as_f64() {
                    rusqlite::types::Value::Real(f)
                } else {
                    rusqlite::types::Value::Text(n.to_string())
                }
            }
            Value::String(s) => rusqlite::types::Value::Text(s.clone()),
            _ => rusqlite::types::Value::Text(v.to_string()),
        };
        rusqlite_params.push(rv);
    }

    let sql = format!("SELECT * FROM {table} WHERE {}", where_parts.join(" AND "));
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let col_names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();

    let mut rows = stmt
        .query(rusqlite::params_from_iter(rusqlite_params.iter()))
        .map_err(|e| e.to_string())?;
    if let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let mut vals = Vec::with_capacity(col_names.len());
        for i in 0..col_names.len() {
            let v = row.get_ref(i).map_err(|e| e.to_string())?;
            vals.push(sqlite_ref_to_json(v));
        }
        Ok(Some((col_names, vals)))
    } else {
        Ok(None)
    }
}

/// Pushes all pending `_sync_outbox` entries to Turso.
pub async fn push_outbox(db: &Database) -> Result<usize, String> {
    let cfg = load_config(db)?;
    if !cfg.enabled || cfg.url.trim().is_empty() {
        return Ok(0);
    }

    let pipeline_url = normalize_turso_http_url(&cfg.url)?;
    let client = build_http_client()?;
    let mut total_pushed = 0usize;

    loop {
        let entries = read_outbox_entries(db)?;
        if entries.is_empty() {
            break;
        }

        // Coalesce operations for the same (table_name, pk_json), keeping the latest op
        let mut latest_by_key: HashMap<(String, String), OutboxEntry> = HashMap::new();
        let mut max_id = 0i64;
        for entry in &entries {
            if entry.id > max_id {
                max_id = entry.id;
            }
            latest_by_key.insert(
                (entry.table_name.clone(), entry.pk_json.clone()),
                entry.clone(),
            );
        }

        let mut stmts: Vec<(String, Vec<Value>)> = Vec::new();
        stmts.push(("PRAGMA foreign_keys = OFF".to_string(), vec![]));

        {
            let conn = db.lock_conn()?;
            for entry in latest_by_key.values() {
                let pk_val: Value =
                    serde_json::from_str(&entry.pk_json).unwrap_or_else(|_| json!({}));
                let pk_map = match pk_val.as_object() {
                    Some(m) if !m.is_empty() => m,
                    _ => continue,
                };

                if entry.op == "DELETE" {
                    let mut where_parts = Vec::new();
                    let mut args = Vec::new();
                    for (k, v) in pk_map {
                        where_parts.push(format!("{k} = ?"));
                        args.push(v.clone());
                    }
                    stmts.push((
                        format!(
                            "DELETE FROM {} WHERE {}",
                            entry.table_name,
                            where_parts.join(" AND ")
                        ),
                        args,
                    ));
                } else if let Some((cols, vals)) = read_row_by_pk(&conn, &entry.table_name, pk_map)?
                {
                    let placeholders: Vec<&str> = cols.iter().map(|_| "?").collect();
                    let sql = format!(
                        "INSERT OR REPLACE INTO {} ({}) VALUES ({})",
                        entry.table_name,
                        cols.join(", "),
                        placeholders.join(", ")
                    );
                    stmts.push((sql, vals));
                }
            }
        }

        stmts.push(("PRAGMA foreign_keys = ON".to_string(), vec![]));

        if stmts.len() > 2 {
            execute_turso_pipeline(&client, &pipeline_url, &cfg.auth_token, stmts).await?;
            total_pushed += latest_by_key.len();
        }

        let conn = db.lock_conn()?;
        conn.execute("DELETE FROM _sync_outbox WHERE id <= ?1", params![max_id])
            .map_err(|e| e.to_string())?;
    }

    set_sync_status(db, true, None, total_pushed > 0);
    Ok(total_pushed)
}

async fn seed_turso_from_local(
    db: &Database,
    client: &reqwest::Client,
    pipeline_url: &str,
    auth_token: &str,
) -> Result<usize, String> {
    let mut stmts: Vec<(String, Vec<Value>)> = Vec::new();
    stmts.push(("PRAGMA foreign_keys = OFF".to_string(), vec![]));
    let mut row_count = 0usize;

    {
        let conn = db.lock_conn()?;
        for &(table, _) in SYNC_TABLES {
            let sql_sel = if table == "app_settings" {
                "SELECT * FROM app_settings WHERE key NOT LIKE 'turso_%'".to_string()
            } else {
                format!("SELECT * FROM {table}")
            };
            let mut stmt = match conn.prepare(&sql_sel) {
                Ok(s) => s,
                Err(_) => continue,
            };
            let col_names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
            let placeholders: Vec<&str> = col_names.iter().map(|_| "?").collect();
            let insert_sql = format!(
                "INSERT OR REPLACE INTO {table} ({}) VALUES ({})",
                col_names.join(", "),
                placeholders.join(", ")
            );

            let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
            while let Some(row) = rows.next().map_err(|e| e.to_string())? {
                let mut vals = Vec::with_capacity(col_names.len());
                for i in 0..col_names.len() {
                    vals.push(sqlite_ref_to_json(row.get_ref(i).map_err(|e| e.to_string())?));
                }
                stmts.push((insert_sql.clone(), vals));
                row_count += 1;
            }
        }
    }

    stmts.push(("PRAGMA foreign_keys = ON".to_string(), vec![]));

    if row_count > 0 {
        // Send in chunks of 150 statements to keep HTTP payload sizes reasonable
        for chunk in stmts.chunks(150) {
            execute_turso_pipeline(client, pipeline_url, auth_token, chunk.to_vec()).await?;
        }
    }

    Ok(row_count)
}

async fn pull_from_turso(
    db: &Database,
    client: &reqwest::Client,
    pipeline_url: &str,
    auth_token: &str,
) -> Result<usize, String> {
    let select_stmts: Vec<(String, Vec<Value>)> = SYNC_TABLES
        .iter()
        .map(|&(table, _)| {
            let sql = if table == "app_settings" {
                "SELECT * FROM app_settings WHERE key NOT LIKE 'turso_%'".to_string()
            } else {
                format!("SELECT * FROM {table}")
            };
            (sql, vec![])
        })
        .collect();

    let results =
        execute_turso_pipeline(client, pipeline_url, auth_token, select_stmts).await?;

    let mut pulled_rows = 0usize;
    let conn = db.lock_conn()?;

    write_meta(&conn, "suppress_triggers", "1")?;
    let _ = conn.execute_batch("PRAGMA foreign_keys = OFF;");

    let apply_res: Result<(), String> = (|| {
        for ((table, _), res) in SYNC_TABLES.iter().zip(results.iter()) {
            if res.cols.is_empty() || res.rows.is_empty() {
                continue;
            }
            let placeholders: Vec<&str> = res.cols.iter().map(|_| "?").collect();
            let sql = format!(
                "INSERT OR REPLACE INTO {table} ({}) VALUES ({})",
                res.cols.join(", "),
                placeholders.join(", ")
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            for row in &res.rows {
                let params_vec: Vec<rusqlite::types::Value> =
                    row.iter().map(hrana_cell_to_rusqlite).collect();
                stmt.execute(rusqlite::params_from_iter(params_vec.iter()))
                    .map_err(|e| format!("Falha ao aplicar linha remota em {table}: {e}"))?;
                pulled_rows += 1;
            }
        }
        Ok(())
    })();

    let _ = conn.execute_batch("PRAGMA foreign_keys = ON;");
    let _ = write_meta(&conn, "suppress_triggers", "0");
    apply_res?;

    Ok(pulled_rows)
}

/// Full bidirectional sync:
/// 1. Ensures Turso tables/columns exist.
/// 2. Pushes any pending local outbox mutations.
/// 3. If Turso has no users yet, seeds Turso from local SQLite; otherwise pulls remote rows into local SQLite.
pub async fn sync_now(db: &Database) -> Result<SyncResult, String> {
    let cfg = load_config(db)?;
    if !cfg.enabled || cfg.url.trim().is_empty() {
        return Err("Sincronização Turso não está habilitada.".to_string());
    }

    let pipeline_url = match normalize_turso_http_url(&cfg.url) {
        Ok(u) => u,
        Err(e) => {
            set_sync_status(db, false, Some(&e), false);
            return Err(e);
        }
    };
    let client = build_http_client()?;

    if let Err(e) = ensure_turso_schema(db, &client, &pipeline_url, &cfg.auth_token).await {
        set_sync_status(db, false, Some(&e), false);
        return Err(e);
    }

    let pushed = match push_outbox(db).await {
        Ok(n) => n,
        Err(e) => {
            set_sync_status(db, false, Some(&e), false);
            return Err(e);
        }
    };

    // Check if Turso already has data (users or plugins)
    let count_res = execute_turso_pipeline(
        &client,
        &pipeline_url,
        &cfg.auth_token,
        vec![("SELECT COUNT(*) AS cnt FROM users".to_string(), vec![])],
    )
    .await;

    let remote_users_count: i64 = match count_res {
        Ok(res) => res
            .first()
            .and_then(|r| r.rows.first())
            .and_then(|row| row.first())
            .and_then(|cell| cell.get("value"))
            .and_then(|v| v.as_str())
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(0),
        Err(e) => {
            set_sync_status(db, false, Some(&e), false);
            return Err(e);
        }
    };

    let mut seeded = 0usize;
    let mut pulled = 0usize;

    if remote_users_count == 0 {
        seeded = match seed_turso_from_local(db, &client, &pipeline_url, &cfg.auth_token).await {
            Ok(n) => n,
            Err(e) => {
                set_sync_status(db, false, Some(&e), false);
                return Err(e);
            }
        };
        // Clear any outbox items covered by initial seed
        if let Ok(conn) = db.lock_conn() {
            let _ = conn.execute("DELETE FROM _sync_outbox", []);
        }
    } else {
        pulled = match pull_from_turso(db, &client, &pipeline_url, &cfg.auth_token).await {
            Ok(n) => n,
            Err(e) => {
                set_sync_status(db, false, Some(&e), false);
                return Err(e);
            }
        };
    }

    set_sync_status(db, true, None, true);
    let now = Utc::now().to_rfc3339();
    let pending_count: i64 = db
        .lock_conn()
        .ok()
        .and_then(|c| {
            c.query_row("SELECT COUNT(*) FROM _sync_outbox", [], |r| r.get(0))
                .ok()
        })
        .unwrap_or(0);

    Ok(SyncResult {
        pushed,
        pulled,
        seeded,
        pending_count,
        last_sync_at: now,
        online: true,
    })
}

/// Spawns a background loop that flushes `_sync_outbox` to Turso every 15 seconds when enabled.
pub fn spawn_background_sync(db: Arc<Database>) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(15));
        loop {
            interval.tick().await;
            let cfg = match load_config(&db) {
                Ok(c) => c,
                Err(_) => continue,
            };
            if !cfg.enabled || cfg.url.trim().is_empty() {
                continue;
            }

            let pending: i64 = db
                .lock_conn()
                .ok()
                .and_then(|c| {
                    c.query_row("SELECT COUNT(*) FROM _sync_outbox", [], |r| r.get(0))
                        .ok()
                })
                .unwrap_or(0);

            if pending > 0 {
                if let Err(e) = push_outbox(&db).await {
                    set_sync_status(&db, false, Some(&e), false);
                }
            }
        }
    });
}

