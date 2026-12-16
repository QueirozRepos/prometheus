use crate::server::ServerState;
use axum::{
    extract::State,
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Duration, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::sync::Arc;

const PBKDF2_ITERATIONS: u32 = 100_000;
const PBKDF2_KEYLEN: usize = 32;
const SESSION_TTL_DAYS: i64 = 30;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthUser {
    pub id: String,
    pub username: String,
    pub email: String,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
struct RegisterPayload {
    username: Option<String>,
    email: Option<String>,
    password: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LoginPayload {
    identifier: Option<String>,
    username: Option<String>,
    email: Option<String>,
    password: Option<String>,
}

fn random_bytes(buf: &mut [u8]) -> Result<(), String> {
    getrandom::fill(buf).map_err(|e| format!("Falha ao gerar bytes aleatórios: {e}"))
}

fn hmac_sha256(key: &[u8], data: &[u8]) -> [u8; 32] {
    const BLOCK_SIZE: usize = 64;
    let mut key_block = [0u8; BLOCK_SIZE];
    if key.len() > BLOCK_SIZE {
        let mut h = Sha256::new();
        h.update(key);
        let digest = h.finalize();
        key_block[..32].copy_from_slice(&digest);
    } else {
        key_block[..key.len()].copy_from_slice(key);
    }

    let mut ipad = [0x36u8; BLOCK_SIZE];
    let mut opad = [0x5cu8; BLOCK_SIZE];
    for i in 0..BLOCK_SIZE {
        ipad[i] ^= key_block[i];
        opad[i] ^= key_block[i];
    }

    let mut inner = Sha256::new();
    inner.update(ipad);
    inner.update(data);
    let inner_hash = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(opad);
    outer.update(inner_hash);
    let outer_hash = outer.finalize();

    let mut out = [0u8; 32];
    out.copy_from_slice(&outer_hash);
    out
}

fn pbkdf2_sha256(password: &[u8], salt: &[u8], iterations: u32, keylen: usize) -> Vec<u8> {
    let mut dk = Vec::with_capacity(keylen);
    let mut block_index: u32 = 1;

    while dk.len() < keylen {
        let mut salt_and_index = Vec::with_capacity(salt.len() + 4);
        salt_and_index.extend_from_slice(salt);
        salt_and_index.extend_from_slice(&block_index.to_be_bytes());

        let mut u = hmac_sha256(password, &salt_and_index);
        let mut t = u;

        for _ in 1..iterations {
            u = hmac_sha256(password, &u);
            for (tb, ub) in t.iter_mut().zip(u.iter()) {
                *tb ^= *ub;
            }
        }

        let needed = (keylen - dk.len()).min(32);
        dk.extend_from_slice(&t[..needed]);
        block_index += 1;
    }

    dk
}

pub fn hash_password(password: &str) -> Result<String, String> {
    let mut salt = [0u8; 16];
    random_bytes(&mut salt)?;
    let derived = pbkdf2_sha256(password.as_bytes(), &salt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN);
    Ok(format!(
        "pbkdf2_sha256${}${}${}",
        PBKDF2_ITERATIONS,
        hex::encode(salt),
        hex::encode(derived)
    ))
}

pub fn verify_password(password: &str, stored_hash: &str) -> bool {
    let parts: Vec<&str> = stored_hash.split('$').collect();
    if parts.len() != 4 || parts[0] != "pbkdf2_sha256" {
        return false;
    }

    let iterations: u32 = match parts[1].parse() {
        Ok(v) if v >= 1000 => v,
        _ => return false,
    };
    let salt = match hex::decode(parts[2]) {
        Ok(s) if !s.is_empty() => s,
        _ => return false,
    };
    let expected = match hex::decode(parts[3]) {
        Ok(e) if !e.is_empty() => e,
        _ => return false,
    };

    let derived = pbkdf2_sha256(password.as_bytes(), &salt, iterations, expected.len());
    if derived.len() != expected.len() {
        return false;
    }

    let mut diff = 0u8;
    for (a, b) in derived.iter().zip(expected.iter()) {
        diff |= a ^ b;
    }
    diff == 0
}

fn table_exists(conn: &Connection, table_name: &str) -> bool {
    conn.query_row(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?1",
        params![table_name],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .ok()
    .flatten()
    .is_some()
}

pub fn get_table_columns(conn: &Connection, table_name: &str) -> Vec<String> {
    let sql = format!("PRAGMA table_info(\"{}\")", table_name.replace('"', "\"\""));
    let Ok(mut stmt) = conn.prepare(&sql) else {
        return Vec::new();
    };
    let Ok(rows) = stmt.query_map([], |row| row.get::<_, String>(1)) else {
        return Vec::new();
    };
    rows.filter_map(Result::ok).collect()
}

fn ensure_column(
    conn: &Connection,
    table_name: &str,
    col_name: &str,
    col_def: &str,
) -> Result<(), String> {
    if !table_exists(conn, table_name) {
        return Ok(());
    }
    let cols = get_table_columns(conn, table_name);
    if !cols.iter().any(|c| c == col_name) {
        let sql = format!(
            "ALTER TABLE \"{}\" ADD COLUMN {} {}",
            table_name.replace('"', "\"\""),
            col_name,
            col_def
        );
        conn.execute(&sql, []).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn init_auth_and_migrate_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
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
        ",
    )
    .map_err(|e| format!("Falha ao inicializar schema de autenticação: {e}"))?;

    ensure_column(conn, "plugins", "tested_for_version", "TEXT DEFAULT '1.0.0'")?;
    ensure_column(conn, "plugins", "owner_user_id", "TEXT")?;

    let first_user_id: Option<String> = conn
        .query_row(
            "SELECT id FROM users ORDER BY created_at ASC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let Some(owner_id) = first_user_id else {
        // Banco limpo sem usuários: garante apenas que plugin_kv tenha a coluna user_id
        if table_exists(conn, "plugin_kv") {
            let kv_cols = get_table_columns(conn, "plugin_kv");
            if !kv_cols.iter().any(|c| c == "user_id") {
                conn.execute_batch(
                    "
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
                    ",
                )
                .map_err(|e| format!("Falha ao recriar plugin_kv: {e}"))?;
            }
        }
        return Ok(());
    };

    let existing_prefs_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM user_plugin_prefs WHERE user_id = ?1",
            params![&owner_id],
            |r| r.get(0),
        )
        .unwrap_or(0);

    if existing_prefs_count == 0 && table_exists(conn, "plugins") {
        conn.execute(
            "INSERT OR IGNORE INTO user_plugin_prefs (user_id, plugin_id, enabled, pinned, open_count, last_opened_at)
             SELECT ?1, id, enabled, pinned, open_count, last_opened_at FROM plugins",
            params![&owner_id],
        )
        .map_err(|e| e.to_string())?;

        conn.execute(
            "UPDATE plugins SET owner_user_id = ?1 WHERE kind != 'builtin' AND (owner_user_id IS NULL OR owner_user_id = '')",
            params![&owner_id],
        )
        .map_err(|e| e.to_string())?;
    }

    if table_exists(conn, "app_settings") {
        let has_user_settings: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM user_settings WHERE user_id = ?1",
                params![&owner_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if has_user_settings == 0 {
            conn.execute(
                "INSERT OR IGNORE INTO user_settings (user_id, key, value_json, updated_at)
                 SELECT ?1, key, value_json, updated_at FROM app_settings",
                params![&owner_id],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    if table_exists(conn, "plugin_kv") {
        let kv_cols = get_table_columns(conn, "plugin_kv");
        if !kv_cols.iter().any(|c| c == "user_id") {
            let safe_owner = owner_id.replace('\'', "''");
            conn.execute_batch(&format!(
                "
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
                SELECT '{safe_owner}', plugin_id, key, value_json, updated_at FROM plugin_kv_old;
                DROP TABLE plugin_kv_old;
                COMMIT;
                PRAGMA foreign_keys = ON;
                "
            ))
            .map_err(|e| e.to_string())?;
        }
    }

    if table_exists(conn, "test_projects") {
        let tp_cols = get_table_columns(conn, "test_projects");
        if !tp_cols.iter().any(|c| c == "user_id") {
            let safe_owner = owner_id.replace('\'', "''");
            conn.execute_batch(&format!(
                "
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
                SELECT id, '{safe_owner}', name, description, icon, is_default, created_at, updated_at FROM test_projects_old;
                DROP TABLE test_projects_old;
                COMMIT;
                PRAGMA foreign_keys = ON;
                "
            ))
            .map_err(|e| e.to_string())?;
        }
    }

    if table_exists(conn, "api_credentials") {
        let cred_cols = get_table_columns(conn, "api_credentials");
        if !cred_cols.iter().any(|c| c == "user_id") {
            let safe_owner = owner_id.replace('\'', "''");
            conn.execute_batch(&format!(
                "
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
                SELECT id, '{safe_owner}', var_name, key_value, description, project_id, created_at, updated_at FROM api_credentials_old;
                DROP TABLE api_credentials_old;
                CREATE INDEX IF NOT EXISTS idx_api_credentials_var ON api_credentials(user_id, var_name);
                COMMIT;
                PRAGMA foreign_keys = ON;
                "
            ))
            .map_err(|e| e.to_string())?;
        }
    }

    let safe_owner = owner_id.replace('\'', "''");
    let default_user_col = format!("TEXT NOT NULL DEFAULT '{safe_owner}'");
    ensure_column(conn, "test_environments", "user_id", &default_user_col)?;
    ensure_column(conn, "test_modules", "user_id", &default_user_col)?;
    ensure_column(conn, "test_runs", "user_id", &default_user_col)?;
    ensure_column(conn, "tasks", "user_id", &default_user_col)?;
    ensure_column(conn, "checklist_templates", "user_id", &default_user_col)?;

    conn.execute_batch(
        "
        CREATE INDEX IF NOT EXISTS idx_test_envs_user ON test_environments(user_id, project_id);
        CREATE INDEX IF NOT EXISTS idx_test_mods_user ON test_modules(user_id, project_id);
        CREATE INDEX IF NOT EXISTS idx_test_runs_user ON test_runs(user_id, project_id);
        CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id, parent_id);
        CREATE INDEX IF NOT EXISTS idx_tpls_user ON checklist_templates(user_id);
        ",
    )
    .map_err(|e| e.to_string())?;

    Ok(())
}

fn create_session(conn: &Connection, user_id: &str) -> Result<String, String> {
    let mut raw = [0u8; 32];
    random_bytes(&mut raw)?;
    let token = hex::encode(raw);
    let now = Utc::now();
    let expires = now + Duration::days(SESSION_TTL_DAYS);

    conn.execute(
        "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)",
        params![token, user_id, now.to_rfc3339(), expires.to_rfc3339()],
    )
    .map_err(|e| e.to_string())?;

    Ok(token)
}

fn extract_bearer_token(headers: &HeaderMap) -> Option<String> {
    let auth = headers.get(header::AUTHORIZATION)?.to_str().ok()?.trim();
    if auth.len() < 7 {
        return None;
    }
    let (scheme, rest) = auth.split_at(6);
    if !scheme.eq_ignore_ascii_case("Bearer") {
        return None;
    }
    let token = rest.trim();
    if token.is_empty() {
        None
    } else {
        Some(token.to_string())
    }
}

pub fn get_user_from_headers(
    state: &ServerState,
    headers: &HeaderMap,
) -> Result<Option<(AuthUser, String)>, String> {
    let Some(token) = extract_bearer_token(headers) else {
        return Ok(None);
    };

    let conn = state.db.lock_conn()?;
    let row: Option<(String, String, String, String, String)> = conn
        .query_row(
            "SELECT u.id, u.username, u.email, u.created_at, s.expires_at
             FROM sessions s
             JOIN users u ON u.id = s.user_id
             WHERE s.token = ?1",
            params![&token],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let Some((id, username, email, created_at, expires_at)) = row else {
        return Ok(None);
    };

    if let Ok(exp) = DateTime::parse_from_rfc3339(&expires_at) {
        if exp.with_timezone(&Utc) < Utc::now() {
            let _ = conn.execute("DELETE FROM sessions WHERE token = ?1", params![&token]);
            return Ok(None);
        }
    }

    Ok(Some((
        AuthUser {
            id,
            username,
            email,
            created_at,
        },
        token,
    )))
}

pub fn require_auth_user(
    state: &ServerState,
    headers: &HeaderMap,
) -> Result<AuthUser, (StatusCode, Json<Value>)> {
    match get_user_from_headers(state, headers) {
        Ok(Some((user, _))) => Ok(user),
        Ok(None) => Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "Autenticação necessária" })),
        )),
        Err(e) => Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": e })),
        )),
    }
}

pub fn attach_auth_routes(router: Router<Arc<ServerState>>) -> Router<Arc<ServerState>> {
    router
        .route("/api/auth/register", post(register))
        .route("/api/auth/login", post(login))
        .route("/api/auth/me", get(me))
        .route("/api/auth/logout", post(logout))
}

fn is_valid_username(username: &str) -> bool {
    let len = username.len();
    (3..=32).contains(&len)
        && username
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '-')
}

fn is_valid_email(email: &str) -> bool {
    if email.contains(char::is_whitespace) {
        return false;
    }
    let Some((local, domain)) = email.split_once('@') else {
        return false;
    };
    !local.is_empty() && domain.contains('.') && !domain.starts_with('.') && !domain.ends_with('.')
}

async fn register(
    State(state): State<Arc<ServerState>>,
    Json(payload): Json<RegisterPayload>,
) -> impl IntoResponse {
    let username = payload.username.unwrap_or_default().trim().to_string();
    let email = payload.email.unwrap_or_default().trim().to_lowercase();
    let password = payload.password.unwrap_or_default();

    if !is_valid_username(&username) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({
                "ok": false,
                "error": "Nome de usuário deve ter 3–32 caracteres (letras, números, _, . ou -)."
            })),
        );
    }
    if !is_valid_email(&email) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Informe um e-mail válido." })),
        );
    }
    if password.chars().count() < 6 {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "A senha deve ter pelo menos 6 caracteres." })),
        );
    }

    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": e })),
            )
        }
    };

    let exists: Option<String> = match conn
        .query_row(
            "SELECT id FROM users WHERE LOWER(username) = LOWER(?1) OR LOWER(email) = LOWER(?2)",
            params![&username, &email],
            |r| r.get(0),
        )
        .optional()
    {
        Ok(v) => v,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": e.to_string() })),
            )
        }
    };

    if exists.is_some() {
        return (
            StatusCode::CONFLICT,
            Json(json!({ "ok": false, "error": "Nome de usuário ou e-mail já cadastrado." })),
        );
    }

    let mut suffix = [0u8; 4];
    if let Err(e) = random_bytes(&mut suffix) {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": e })),
        );
    }
    let user_id = format!("usr_{}_{}", Utc::now().timestamp_millis(), hex::encode(suffix));
    let now = Utc::now().to_rfc3339();
    let password_hash = match hash_password(&password) {
        Ok(h) => h,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": e })),
            )
        }
    };

    if let Err(e) = conn.execute(
        "INSERT INTO users (id, username, email, password_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![&user_id, &username, &email, &password_hash, &now],
    ) {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": e.to_string() })),
        );
    }

    let _ = conn.execute(
        "INSERT OR IGNORE INTO test_projects (id, user_id, name, description, icon, is_default)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            "site",
            &user_id,
            "Site Principal",
            "APIs e Endpoints do Portal / Site Principal",
            "fa-globe",
            1
        ],
    );

    let token = match create_session(&conn, &user_id) {
        Ok(t) => t,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": e })),
            )
        }
    };

    (
        StatusCode::CREATED,
        Json(json!({
            "ok": true,
            "token": token,
            "user": {
                "id": user_id,
                "username": username,
                "email": email,
                "createdAt": now
            }
        })),
    )
}

async fn login(
    State(state): State<Arc<ServerState>>,
    Json(payload): Json<LoginPayload>,
) -> impl IntoResponse {
    let identifier = payload
        .identifier
        .or(payload.username)
        .or(payload.email)
        .unwrap_or_default()
        .trim()
        .to_string();
    let password = payload.password.unwrap_or_default();

    if identifier.is_empty() || password.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Informe usuário/e-mail e senha." })),
        );
    }

    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": e })),
            )
        }
    };

    let user_row: Option<(String, String, String, String, String)> = match conn
        .query_row(
            "SELECT id, username, email, password_hash, created_at
             FROM users
             WHERE LOWER(username) = LOWER(?1) OR LOWER(email) = LOWER(?1)",
            params![&identifier],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()
    {
        Ok(v) => v,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": e.to_string() })),
            )
        }
    };

    let Some((id, username, email, password_hash, created_at)) = user_row else {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "Usuário/e-mail ou senha inválidos." })),
        );
    };

    if !verify_password(&password, &password_hash) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "Usuário/e-mail ou senha inválidos." })),
        );
    }

    let token = match create_session(&conn, &id) {
        Ok(t) => t,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": e })),
            )
        }
    };

    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "token": token,
            "user": {
                "id": id,
                "username": username,
                "email": email,
                "createdAt": created_at
            }
        })),
    )
}

async fn me(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match get_user_from_headers(&state, &headers) {
        Ok(Some((user, _))) => (StatusCode::OK, Json(json!({ "ok": true, "user": user }))),
        Ok(None) => (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "Sessão expirada ou não autenticada." })),
        ),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "ok": false, "error": e })),
        ),
    }
}

async fn logout(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if let Ok(Some((_, token))) = get_user_from_headers(&state, &headers) {
        if let Ok(conn) = state.db.lock_conn() {
            let _ = conn.execute("DELETE FROM sessions WHERE token = ?1", params![token]);
        }
    }
    (StatusCode::OK, Json(json!({ "ok": true })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pbkdf2_hash_and_verify_roundtrip() {
        let sample_password = "SamplePassword#123";
        let hash = hash_password(sample_password).expect("hash should succeed");
        assert!(hash.starts_with("pbkdf2_sha256$100000$"));
        assert!(verify_password(sample_password, &hash));
        assert!(!verify_password("wrong_password", &hash));
    }

    #[test]
    fn pbkdf2_matches_rfc6070_vector_sha256() {
        // Test vector: P="password", S="salt", c=1, dkLen=32
        // Expected: 120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b
        let out = pbkdf2_sha256(b"password", b"salt", 1, 32);
        assert_eq!(
            hex::encode(out),
            "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b"
        );
    }

    #[test]
    fn database_open_and_auth_migration_is_idempotent() {
        let mut temp_path = std::env::temp_dir();
        temp_path.push(format!("prometheus_auth_test_{}.db", Utc::now().timestamp_nanos_opt().unwrap_or(0)));

        {
            let db = crate::db::Database::open(&temp_path).expect("first open should succeed");
            let conn = db.lock_conn().expect("lock should succeed");
            let users_count: i64 = conn
                .query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0))
                .expect("users table should exist");
            assert_eq!(users_count, 0, "fresh database must start with zero users");
        }

        // Re-opening an already-migrated DB must succeed cleanly
        {
            let _db = crate::db::Database::open(&temp_path).expect("second open should succeed");
        }

        let _ = std::fs::remove_file(&temp_path);
    }
}
