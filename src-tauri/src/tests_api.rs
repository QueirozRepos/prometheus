use crate::auth::require_auth_user;
use crate::server::ServerState;
use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderName, HeaderValue, StatusCode},
    response::IntoResponse,
    routing::{delete, get, patch, post, put},
    Json, Router,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;

pub fn init_tests_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS test_projects (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            icon TEXT DEFAULT 'fa-globe',
            is_default INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS api_credentials (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            var_name TEXT UNIQUE NOT NULL,
            key_value TEXT NOT NULL,
            description TEXT DEFAULT '',
            project_id TEXT DEFAULT 'all',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS test_environments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            type TEXT NOT NULL DEFAULT 'LOCAL',
            base_url TEXT NOT NULL,
            is_default INTEGER DEFAULT 0,
            project_id TEXT DEFAULT 'site',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS test_modules (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT DEFAULT 'Geral',
            description TEXT DEFAULT '',
            route TEXT NOT NULL,
            method TEXT NOT NULL DEFAULT 'GET',
            expected_status INTEGER DEFAULT 200,
            acceptable_statuses TEXT DEFAULT '200',
            query_params TEXT DEFAULT '[]',
            endpoints TEXT DEFAULT '[]',
            auth_type TEXT DEFAULT 'NONE',
            auth_key_var TEXT DEFAULT '',
            auth_header_name TEXT DEFAULT 'Authorization',
            schema_definition TEXT DEFAULT '{}',
            timeout_ms INTEGER DEFAULT 5000,
            is_active INTEGER DEFAULT 1,
            is_locked INTEGER DEFAULT 0,
            order_index INTEGER DEFAULT 0,
            project_id TEXT DEFAULT 'site',
            base_route TEXT DEFAULT '',
            global_path_params TEXT DEFAULT '{}',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS test_module_endpoints (
            id TEXT PRIMARY KEY,
            module_id TEXT NOT NULL,
            route TEXT NOT NULL,
            use_base_route INTEGER DEFAULT 0,
            query_params_str TEXT DEFAULT '',
            path_params TEXT DEFAULT '{}',
            expected_status INTEGER DEFAULT 200,
            acceptable_statuses TEXT DEFAULT '200',
            schema_definition TEXT DEFAULT '{}',
            order_index INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (module_id) REFERENCES test_modules(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS test_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            module_id TEXT NOT NULL,
            module_name TEXT NOT NULL,
            module_type TEXT,
            server_type TEXT DEFAULT 'LOCAL',
            server_host TEXT DEFAULT 'http://localhost:3000',
            status TEXT NOT NULL,
            passed_count INTEGER DEFAULT 0,
            warning_count INTEGER DEFAULT 0,
            failed_count INTEGER DEFAULT 0,
            duration_ms INTEGER DEFAULT 0,
            logs_json TEXT NOT NULL,
            project_id TEXT DEFAULT 'site',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_api_credentials_var ON api_credentials(var_name);
        CREATE INDEX IF NOT EXISTS idx_test_environments_project ON test_environments(project_id);
        CREATE INDEX IF NOT EXISTS idx_test_modules_project ON test_modules(project_id);
        CREATE INDEX IF NOT EXISTS idx_test_module_endpoints_module_id ON test_module_endpoints(module_id);
        CREATE INDEX IF NOT EXISTS idx_test_runs_project ON test_runs(project_id);
        ",
    )
    .map_err(|e| format!("Falha ao criar tabelas da Central de Testes: {e}"))?;

    let proj_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM test_projects", [], |r| r.get(0))
        .unwrap_or(0);
    if proj_count == 0 {
        let _ = conn.execute(
            "INSERT INTO test_projects (id, name, description, icon, is_default) VALUES (?1, ?2, ?3, ?4, ?5)",
            params!["site", "Site Principal", "APIs e Endpoints do Portal / Site Principal", "fa-globe", 1],
        );
        let _ = conn.execute(
            "INSERT INTO test_projects (id, name, description, icon, is_default) VALUES (?1, ?2, ?3, ?4, ?5)",
            params!["wiki", "Wiki", "APIs e Base de Conhecimento da Wiki", "fa-book-open", 0],
        );
    }

    Ok(())
}

pub fn attach_tests_routes(router: Router<Arc<ServerState>>) -> Router<Arc<ServerState>> {
    router
        .route("/api/tests/projects", get(list_projects).post(create_project))
        .route(
            "/api/tests/projects/:id",
            put(update_project).delete(delete_project),
        )
        .route("/api/tests/modules", get(list_modules).post(create_module))
        .route(
            "/api/tests/modules/:id",
            get(get_module).put(update_module).delete(delete_module),
        )
        .route("/api/tests/modules/:id/lock", patch(toggle_module_lock))
        .route("/api/tests/modules/:id/duplicate", post(duplicate_module))
        .route(
            "/api/tests/credentials",
            get(list_credentials).post(save_credential),
        )
        .route("/api/tests/credentials/:id", delete(delete_credential))
        .route(
            "/api/tests/environments",
            get(list_environments).post(save_environment),
        )
        .route(
            "/api/tests/environments/:id",
            put(update_environment).delete(delete_environment),
        )
        .route("/api/tests/proxy", get(proxy_get))
        .route("/api/tests/infer-schema", post(infer_schema))
        .route(
            "/api/tests/runs",
            get(list_runs).post(save_run).delete(clear_runs),
        )
        .route("/api/tests/runs/:id", get(get_run_by_id))
        .route("/api/tests/statistics", get(get_statistics))
}

fn err(status: StatusCode, msg: impl Into<String>) -> (StatusCode, Json<Value>) {
    (
        status,
        Json(json!({ "ok": false, "success": false, "message": msg.into() })),
    )
}

#[derive(Deserialize, Default)]
struct FilterQuery {
    project: Option<String>,
    #[serde(rename = "projectId")]
    project_id: Option<String>,
    category: Option<String>,
    search: Option<String>,
    #[serde(rename = "activeOnly")]
    active_only: Option<String>,
    #[serde(rename = "serverType")]
    server_type: Option<String>,
    service: Option<String>,
    limit: Option<i64>,
    offset: Option<i64>,
}

#[derive(Deserialize)]
struct ProxyQuery {
    connect: Option<String>,
    #[serde(rename = "authType")]
    auth_type: Option<String>,
    #[serde(rename = "type")]
    type_alias: Option<String>,
    #[serde(rename = "keyVar")]
    key_var: Option<String>,
    key: Option<String>,
    #[serde(rename = "headerName")]
    header_name: Option<String>,
    timeout: Option<u64>,
}

async fn list_projects(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let mut stmt = match conn.prepare(
        "SELECT id, name, description, icon, is_default, created_at, updated_at
         FROM test_projects WHERE user_id = ?1 ORDER BY is_default DESC, name ASC",
    ) {
        Ok(s) => s,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };
    let rows: Vec<Value> = stmt
        .query_map(params![&user.id], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "name": r.get::<_, String>(1)?,
                "description": r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                "icon": r.get::<_, Option<String>>(3)?.unwrap_or_else(|| "fa-globe".to_string()),
                "is_default": r.get::<_, i64>(4)?,
                "created_at": r.get::<_, Option<String>>(5)?,
                "updated_at": r.get::<_, Option<String>>(6)?,
            }))
        })
        .ok()
        .map(|it| it.filter_map(|r| r.ok()).collect())
        .unwrap_or_default();
    (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": rows })))
}

async fn create_project(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let name = body.get("name").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    if name.is_empty() {
        return err(StatusCode::BAD_REQUEST, "O nome do projeto é obrigatório.");
    }
    let raw_id = body.get("id").and_then(|v| v.as_str()).unwrap_or(&name);
    let id: String = raw_id
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .collect();
    let desc = body.get("description").and_then(|v| v.as_str()).unwrap_or("");
    let icon = body.get("icon").and_then(|v| v.as_str()).unwrap_or("fa-globe");
    let is_default = if body.get("is_default").and_then(|v| v.as_i64()).unwrap_or(0) != 0
        || body.get("is_default").and_then(|v| v.as_bool()).unwrap_or(false)
    {
        1
    } else {
        0
    };

    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    if is_default == 1 {
        let _ = conn.execute(
            "UPDATE test_projects SET is_default = 0 WHERE user_id = ?1",
            params![&user.id],
        );
    }
    if let Err(e) = conn.execute(
        "INSERT INTO test_projects (id, user_id, name, description, icon, is_default) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, &user.id, name, desc, icon, is_default],
    ) {
        return err(StatusCode::BAD_REQUEST, format!("Erro ao criar projeto: {e}"));
    }
    (
        StatusCode::CREATED,
        Json(json!({
            "ok": true,
            "success": true,
            "data": { "id": id, "name": name, "description": desc, "icon": icon, "is_default": is_default }
        })),
    )
}

async fn update_project(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let name = body.get("name").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let desc = body.get("description").and_then(|v| v.as_str()).unwrap_or("");
    let icon = body.get("icon").and_then(|v| v.as_str()).unwrap_or("fa-globe");
    let is_default = if body.get("is_default").and_then(|v| v.as_i64()).unwrap_or(0) != 0
        || body.get("is_default").and_then(|v| v.as_bool()).unwrap_or(false)
    {
        1
    } else {
        0
    };
    if is_default == 1 {
        let _ = conn.execute(
            "UPDATE test_projects SET is_default = 0 WHERE user_id = ?1",
            params![&user.id],
        );
    }
    if let Err(e) = conn.execute(
        "UPDATE test_projects SET name = ?1, description = ?2, icon = ?3, is_default = ?4, updated_at = CURRENT_TIMESTAMP WHERE id = ?5 AND user_id = ?6",
        params![name, desc, icon, is_default, id, &user.id],
    ) {
        return err(StatusCode::BAD_REQUEST, e.to_string());
    }
    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "success": true,
            "data": { "id": id, "name": name, "description": desc, "icon": icon, "is_default": is_default }
        })),
    )
}

async fn delete_project(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let total: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM test_projects WHERE user_id = ?1",
            params![&user.id],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if total <= 1 {
        return err(StatusCode::BAD_REQUEST, "Não é possível excluir o único projeto cadastrado.");
    }
    let _ = conn.execute(
        "DELETE FROM test_projects WHERE id = ?1 AND user_id = ?2",
        params![id, &user.id],
    );
    (StatusCode::OK, Json(json!({ "ok": true, "success": true })))
}

fn load_module_endpoints(conn: &Connection, module_id: &str) -> Vec<Value> {
    let mut stmt = match conn.prepare(
        "SELECT id, module_id, route, use_base_route, query_params_str, path_params,
                expected_status, acceptable_statuses, schema_definition, order_index
         FROM test_module_endpoints WHERE module_id = ?1 ORDER BY order_index ASC, id ASC",
    ) {
        Ok(s) => s,
        Err(_) => return vec![],
    };
    stmt.query_map(params![module_id], |r| {
        let schema_str: String = r.get::<_, Option<String>>(8)?.unwrap_or_else(|| "{}".to_string());
        let schema_parsed: Value = serde_json::from_str(&schema_str).unwrap_or_else(|_| json!({}));
        let path_params_str: String = r.get::<_, Option<String>>(5)?.unwrap_or_else(|| "{}".to_string());
        let path_params: Value = serde_json::from_str(&path_params_str).unwrap_or_else(|_| json!({}));
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "module_id": r.get::<_, String>(1)?,
            "route": r.get::<_, String>(2)?,
            "use_base_route": r.get::<_, i64>(3)? != 0,
            "query_params_str": r.get::<_, Option<String>>(4)?.unwrap_or_default(),
            "path_params": path_params,
            "expected_status": r.get::<_, i64>(6)?,
            "acceptable_statuses": r.get::<_, Option<String>>(7)?.unwrap_or_else(|| "200".to_string()),
            "schema_definition": schema_str,
            "schemaParsed": schema_parsed,
            "order_index": r.get::<_, i64>(9)?,
        }))
    })
    .ok()
    .map(|it| it.filter_map(|x| x.ok()).collect())
    .unwrap_or_default()
}

fn hydrate_module_row(conn: &Connection, r: &rusqlite::Row<'_>) -> rusqlite::Result<Value> {
    let id: String = r.get(0)?;
    let endpoints = load_module_endpoints(conn, &id);
    let schema_str: String = r.get::<_, Option<String>>(12)?.unwrap_or_else(|| "{}".to_string());
    let schema_parsed: Value = serde_json::from_str(&schema_str).unwrap_or_else(|_| json!({}));
    let gp_str: String = r.get::<_, Option<String>>(19)?.unwrap_or_else(|| "{}".to_string());
    let gp_parsed: Value = serde_json::from_str(&gp_str).unwrap_or_else(|_| json!({}));
    let cases_count = if endpoints.is_empty() { 1 } else { endpoints.len() };
    let route: String = r.get(4)?;

    Ok(json!({
        "id": id,
        "name": r.get::<_, String>(1)?,
        "category": r.get::<_, Option<String>>(2)?.unwrap_or_else(|| "Geral".to_string()),
        "description": r.get::<_, Option<String>>(3)?.unwrap_or_default(),
        "route": route,
        "method": r.get::<_, Option<String>>(5)?.unwrap_or_else(|| "GET".to_string()),
        "expected_status": r.get::<_, Option<i64>>(6)?.unwrap_or(200),
        "acceptable_statuses": r.get::<_, Option<String>>(7)?.unwrap_or_else(|| "200".to_string()),
        "query_params": r.get::<_, Option<String>>(8)?.unwrap_or_else(|| "[]".to_string()),
        "auth_type": r.get::<_, Option<String>>(9)?.unwrap_or_else(|| "NONE".to_string()),
        "auth_key_var": r.get::<_, Option<String>>(10)?.unwrap_or_default(),
        "auth_header_name": r.get::<_, Option<String>>(11)?.unwrap_or_else(|| "Authorization".to_string()),
        "schema_definition": schema_str,
        "schemaParsed": schema_parsed,
        "timeout_ms": r.get::<_, Option<i64>>(13)?.unwrap_or(5000),
        "is_active": r.get::<_, Option<i64>>(14)?.unwrap_or(1),
        "is_locked": r.get::<_, Option<i64>>(15)?.unwrap_or(0),
        "order_index": r.get::<_, Option<i64>>(16)?.unwrap_or(0),
        "project_id": r.get::<_, Option<String>>(17)?.unwrap_or_else(|| "site".to_string()),
        "base_route": r.get::<_, Option<String>>(18)?.unwrap_or_default(),
        "global_path_params": gp_parsed,
        "endpoints": endpoints,
        "casesCount": cases_count
    }))
}

const MODULE_SELECT: &str =
    "SELECT id, name, category, description, route, method, expected_status, acceptable_statuses,
            query_params, auth_type, auth_key_var, auth_header_name, schema_definition,
            timeout_ms, is_active, is_locked, order_index, project_id, base_route, global_path_params
     FROM test_modules";

fn save_endpoints_list(conn: &Connection, module_id: &str, endpoints: &[Value]) {
    let _ = conn.execute(
        "DELETE FROM test_module_endpoints WHERE module_id = ?1",
        params![module_id],
    );
    for (idx, ep) in endpoints.iter().enumerate() {
        let route = ep.get("route").and_then(|v| v.as_str()).unwrap_or("").trim();
        if route.is_empty() {
            continue;
        }
        let ep_id = ep
            .get("id")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("ep_{module_id}_{}_{}", idx + 1, chrono::Utc::now().timestamp_millis()));
        let use_base = if ep.get("use_base_route").and_then(|v| v.as_bool()).unwrap_or(false)
            || ep.get("use_base_route").and_then(|v| v.as_i64()).unwrap_or(0) != 0
        {
            1
        } else {
            0
        };
        let query_str = ep.get("query_params_str").and_then(|v| v.as_str()).unwrap_or("");
        let path_params = ep
            .get("path_params")
            .map(|v| if v.is_string() { v.as_str().unwrap_or("{}").to_string() } else { v.to_string() })
            .unwrap_or_else(|| "{}".to_string());
        let expected_status = ep.get("expected_status").and_then(|v| v.as_i64()).unwrap_or(200);
        let acceptable = ep.get("acceptable_statuses").and_then(|v| v.as_str()).unwrap_or("200");
        let schema_str = ep
            .get("schema_definition")
            .map(|v| if v.is_string() { v.as_str().unwrap_or("{}").to_string() } else { v.to_string() })
            .unwrap_or_else(|| "{}".to_string());

        let _ = conn.execute(
            "INSERT INTO test_module_endpoints (
                id, module_id, route, use_base_route, query_params_str, path_params,
                expected_status, acceptable_statuses, schema_definition, order_index
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                ep_id,
                module_id,
                route,
                use_base,
                query_str,
                path_params,
                expected_status,
                acceptable,
                schema_str,
                (idx + 1) as i64
            ],
        );
    }
}

async fn list_modules(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Query(q): Query<FilterQuery>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let project = q.project_id.or(q.project).unwrap_or_default();
    let sql = if !project.is_empty() && project != "ALL" {
        format!("{MODULE_SELECT} WHERE user_id = ?1 AND project_id = ?2 ORDER BY order_index ASC, name ASC")
    } else {
        format!("{MODULE_SELECT} WHERE user_id = ?1 ORDER BY order_index ASC, name ASC")
    };
    let mut stmt = match conn.prepare(&sql) {
        Ok(s) => s,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };
    let rows: Vec<Value> = if !project.is_empty() && project != "ALL" {
        stmt.query_map(params![&user.id, project], |r| hydrate_module_row(&conn, r))
            .ok()
            .map(|it| it.filter_map(|x| x.ok()).collect())
            .unwrap_or_default()
    } else {
        stmt.query_map(params![&user.id], |r| hydrate_module_row(&conn, r))
            .ok()
            .map(|it| it.filter_map(|x| x.ok()).collect())
            .unwrap_or_default()
    };
    (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": rows })))
}

async fn get_module(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let sql = format!("{MODULE_SELECT} WHERE id = ?1 AND user_id = ?2");
    let found = conn
        .query_row(&sql, params![id, &user.id], |r| hydrate_module_row(&conn, r))
        .optional()
        .unwrap_or(None);
    match found {
        Some(m) => (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": m }))),
        None => err(StatusCode::NOT_FOUND, "Módulo não encontrado"),
    }
}

async fn create_module(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let id = body
        .get("id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_lowercase())
        .unwrap_or_else(|| format!("mod_{}", chrono::Utc::now().timestamp_millis()));
    let name = body.get("name").and_then(|v| v.as_str()).unwrap_or("Novo Módulo");
    let category = body.get("category").and_then(|v| v.as_str()).unwrap_or("Geral");
    let description = body.get("description").and_then(|v| v.as_str()).unwrap_or("");
    let route = body.get("route").and_then(|v| v.as_str()).unwrap_or("/");
    let expected_status = body.get("expected_status").and_then(|v| v.as_i64()).unwrap_or(200);
    let acceptable = body.get("acceptable_statuses").and_then(|v| v.as_str()).unwrap_or("200");
    let auth_type = body.get("auth_type").and_then(|v| v.as_str()).unwrap_or("NONE");
    let auth_key_var = body.get("auth_key_var").and_then(|v| v.as_str()).unwrap_or("");
    let auth_header = body.get("auth_header_name").and_then(|v| v.as_str()).unwrap_or("Authorization");
    let timeout_ms = body.get("timeout_ms").and_then(|v| v.as_i64()).unwrap_or(5000);
    let is_active = if body.get("is_active").and_then(|v| v.as_i64()).unwrap_or(1) != 0 { 1 } else { 0 };
    let is_locked = if body.get("is_locked").and_then(|v| v.as_i64()).unwrap_or(0) != 0 { 1 } else { 0 };
    let order_index = body.get("order_index").and_then(|v| v.as_i64()).unwrap_or(0);
    let project_id = body.get("project_id").and_then(|v| v.as_str()).unwrap_or("site");
    let base_route = body.get("base_route").and_then(|v| v.as_str()).unwrap_or("");
    let global_params = body
        .get("global_path_params")
        .map(|v| if v.is_string() { v.as_str().unwrap_or("{}").to_string() } else { v.to_string() })
        .unwrap_or_else(|| "{}".to_string());

    if let Err(e) = conn.execute(
        "INSERT INTO test_modules (
            id, user_id, name, category, description, route, method,
            expected_status, acceptable_statuses, query_params,
            auth_type, auth_key_var, auth_header_name, schema_definition,
            timeout_ms, is_active, is_locked, order_index,
            project_id, base_route, global_path_params
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'GET', ?7, ?8, '[]', ?9, ?10, ?11, '{}', ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
        params![
            id, &user.id, name, category, description, route,
            expected_status, acceptable,
            auth_type, auth_key_var, auth_header,
            timeout_ms, is_active, is_locked, order_index,
            project_id, base_route, global_params
        ],
    ) {
        return err(StatusCode::BAD_REQUEST, e.to_string());
    }

    if let Some(eps) = body.get("endpoints").and_then(|v| v.as_array()) {
        save_endpoints_list(&conn, &id, eps);
    }

    let sql = format!("{MODULE_SELECT} WHERE id = ?1 AND user_id = ?2");
    let created = conn
        .query_row(&sql, params![id, &user.id], |r| hydrate_module_row(&conn, r))
        .unwrap_or_else(|_| json!({ "id": id }));
    (StatusCode::CREATED, Json(json!({ "ok": true, "success": true, "data": created })))
}

async fn update_module(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let locked: Option<i64> = conn
        .query_row(
            "SELECT is_locked FROM test_modules WHERE id = ?1 AND user_id = ?2",
            params![id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    match locked {
        None => return err(StatusCode::NOT_FOUND, "Módulo não encontrado."),
        Some(1) => return err(StatusCode::LOCKED, "Este módulo está travado para alterações. Destrave-o antes de editar."),
        _ => {}
    }

    let name = body.get("name").and_then(|v| v.as_str()).unwrap_or("Módulo");
    let category = body.get("category").and_then(|v| v.as_str()).unwrap_or("Geral");
    let description = body.get("description").and_then(|v| v.as_str()).unwrap_or("");
    let route = body.get("route").and_then(|v| v.as_str()).unwrap_or("/");
    let expected_status = body.get("expected_status").and_then(|v| v.as_i64()).unwrap_or(200);
    let acceptable = body.get("acceptable_statuses").and_then(|v| v.as_str()).unwrap_or("200");
    let auth_type = body.get("auth_type").and_then(|v| v.as_str()).unwrap_or("NONE");
    let auth_key_var = body.get("auth_key_var").and_then(|v| v.as_str()).unwrap_or("");
    let auth_header = body.get("auth_header_name").and_then(|v| v.as_str()).unwrap_or("Authorization");
    let timeout_ms = body.get("timeout_ms").and_then(|v| v.as_i64()).unwrap_or(5000);
    let is_active = if body.get("is_active").and_then(|v| v.as_i64()).unwrap_or(1) != 0 { 1 } else { 0 };
    let is_locked = if body.get("is_locked").and_then(|v| v.as_i64()).unwrap_or(0) != 0 { 1 } else { 0 };
    let project_id = body.get("project_id").and_then(|v| v.as_str()).unwrap_or("site");
    let base_route = body.get("base_route").and_then(|v| v.as_str()).unwrap_or("");
    let global_params = body
        .get("global_path_params")
        .map(|v| if v.is_string() { v.as_str().unwrap_or("{}").to_string() } else { v.to_string() })
        .unwrap_or_else(|| "{}".to_string());

    if let Err(e) = conn.execute(
        "UPDATE test_modules SET
            name = ?1, category = ?2, description = ?3, route = ?4, method = 'GET',
            expected_status = ?5, acceptable_statuses = ?6, auth_type = ?7, auth_key_var = ?8,
            auth_header_name = ?9, timeout_ms = ?10, is_active = ?11, is_locked = ?12,
            project_id = ?13, base_route = ?14, global_path_params = ?15, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?16 AND user_id = ?17",
        params![
            name, category, description, route,
            expected_status, acceptable, auth_type, auth_key_var,
            auth_header, timeout_ms, is_active, is_locked,
            project_id, base_route, global_params, id, &user.id
        ],
    ) {
        return err(StatusCode::BAD_REQUEST, e.to_string());
    }

    if let Some(eps) = body.get("endpoints").and_then(|v| v.as_array()) {
        save_endpoints_list(&conn, &id, eps);
    }

    let sql = format!("{MODULE_SELECT} WHERE id = ?1 AND user_id = ?2");
    let updated = conn
        .query_row(&sql, params![id, &user.id], |r| hydrate_module_row(&conn, r))
        .unwrap_or_else(|_| json!({ "id": id }));
    (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": updated })))
}

async fn toggle_module_lock(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let current: Option<i64> = conn
        .query_row(
            "SELECT is_locked FROM test_modules WHERE id = ?1 AND user_id = ?2",
            params![id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    let curr = match current {
        Some(v) => v,
        None => return err(StatusCode::NOT_FOUND, "Módulo não encontrado."),
    };
    let next = match body.get("is_locked") {
        Some(v) if v.is_boolean() => if v.as_bool().unwrap_or(false) { 1 } else { 0 },
        Some(v) if v.is_i64() => if v.as_i64().unwrap_or(0) != 0 { 1 } else { 0 },
        _ => if curr == 0 { 1 } else { 0 },
    };
    let _ = conn.execute(
        "UPDATE test_modules SET is_locked = ?1, updated_at = CURRENT_TIMESTAMP WHERE id = ?2 AND user_id = ?3",
        params![next, id, &user.id],
    );
    let sql = format!("{MODULE_SELECT} WHERE id = ?1 AND user_id = ?2");
    let updated = conn
        .query_row(&sql, params![id, &user.id], |r| hydrate_module_row(&conn, r))
        .unwrap_or_else(|_| json!({ "id": id, "is_locked": next }));
    (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": updated })))
}

async fn duplicate_module(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let sql = format!("{MODULE_SELECT} WHERE id = ?1 AND user_id = ?2");
    let orig = match conn
        .query_row(&sql, params![id, &user.id], |r| hydrate_module_row(&conn, r))
        .optional()
        .unwrap_or(None)
    {
        Some(m) => m,
        None => return err(StatusCode::NOT_FOUND, "Módulo original não encontrado."),
    };
    let new_id = format!("{id}_copy_{}", chrono::Utc::now().timestamp_millis());
    let new_name = format!("{} (Cópia)", orig.get("name").and_then(|v| v.as_str()).unwrap_or("Módulo"));
    let _ = conn.execute(
        "INSERT INTO test_modules (
            id, user_id, name, category, description, route, method,
            expected_status, acceptable_statuses, query_params,
            auth_type, auth_key_var, auth_header_name, schema_definition,
            timeout_ms, is_active, is_locked, order_index,
            project_id, base_route, global_path_params
         )
         SELECT ?1, ?2, ?3, category, description, route, method,
                expected_status, acceptable_statuses, query_params,
                auth_type, auth_key_var, auth_header_name, schema_definition,
                timeout_ms, is_active, 0, order_index + 1,
                project_id, base_route, global_path_params
         FROM test_modules WHERE id = ?4 AND user_id = ?2",
        params![new_id, &user.id, new_name, id],
    );
    if let Some(eps) = orig.get("endpoints").and_then(|v| v.as_array()) {
        let cloned: Vec<Value> = eps
            .iter()
            .enumerate()
            .map(|(idx, ep)| {
                let mut m = ep.clone();
                if let Some(obj) = m.as_object_mut() {
                    obj.insert("id".to_string(), json!(format!("ep_{new_id}_{}", idx + 1)));
                }
                m
            })
            .collect();
        save_endpoints_list(&conn, &new_id, &cloned);
    }
    let created = conn
        .query_row(&sql, params![new_id, &user.id], |r| hydrate_module_row(&conn, r))
        .unwrap_or_else(|_| json!({ "id": new_id }));
    (StatusCode::CREATED, Json(json!({ "ok": true, "success": true, "data": created })))
}

async fn delete_module(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let locked: Option<i64> = conn
        .query_row(
            "SELECT is_locked FROM test_modules WHERE id = ?1 AND user_id = ?2",
            params![id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    if locked == Some(1) {
        return err(StatusCode::LOCKED, "Este módulo está travado e não pode ser excluído. Destrave-o primeiro.");
    }
    if locked.is_some() {
        let _ = conn.execute("DELETE FROM test_module_endpoints WHERE module_id = ?1", params![id]);
        let _ = conn.execute(
            "DELETE FROM test_modules WHERE id = ?1 AND user_id = ?2",
            params![id, &user.id],
        );
    }
    (StatusCode::OK, Json(json!({ "ok": true, "success": true })))
}

async fn list_credentials(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Query(q): Query<FilterQuery>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let project = q.project_id.or(q.project).unwrap_or_default();
    let sql = if !project.is_empty() && project != "ALL" {
        "SELECT id, var_name, key_value, description, project_id, created_at, updated_at
         FROM api_credentials WHERE user_id = ?1 AND (project_id = 'all' OR project_id = ?2) ORDER BY var_name ASC"
    } else {
        "SELECT id, var_name, key_value, description, project_id, created_at, updated_at
         FROM api_credentials WHERE user_id = ?1 ORDER BY var_name ASC"
    };
    let mut stmt = match conn.prepare(sql) {
        Ok(s) => s,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };
    let map_row = |r: &rusqlite::Row<'_>| {
        Ok(json!({
            "id": r.get::<_, i64>(0)?,
            "var_name": r.get::<_, String>(1)?,
            "key_value": r.get::<_, String>(2)?,
            "description": r.get::<_, Option<String>>(3)?.unwrap_or_default(),
            "project_id": r.get::<_, Option<String>>(4)?.unwrap_or_else(|| "all".to_string()),
            "created_at": r.get::<_, Option<String>>(5)?,
            "updated_at": r.get::<_, Option<String>>(6)?,
        }))
    };
    let rows: Vec<Value> = if !project.is_empty() && project != "ALL" {
        stmt.query_map(params![&user.id, project], map_row).ok().map(|i| i.filter_map(|x| x.ok()).collect()).unwrap_or_default()
    } else {
        stmt.query_map(params![&user.id], map_row).ok().map(|i| i.filter_map(|x| x.ok()).collect()).unwrap_or_default()
    };
    (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": rows })))
}

async fn save_credential(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let var_name: String = body
        .get("var_name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_uppercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' { c } else { '_' })
        .collect();
    let key_value = body.get("key_value").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let description = body.get("description").and_then(|v| v.as_str()).unwrap_or("");
    let project_id = body.get("project_id").and_then(|v| v.as_str()).unwrap_or("all");
    if var_name.is_empty() || key_value.is_empty() {
        return err(StatusCode::BAD_REQUEST, "Nome da variável e valor da chave são obrigatórios.");
    }
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    if let Err(e) = conn.execute(
        "INSERT INTO api_credentials (user_id, var_name, key_value, description, project_id)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(user_id, var_name) DO UPDATE SET
            key_value = excluded.key_value,
            description = excluded.description,
            updated_at = CURRENT_TIMESTAMP",
        params![&user.id, var_name, key_value, description, project_id],
    ) {
        return err(StatusCode::BAD_REQUEST, e.to_string());
    }
    let id = conn.last_insert_rowid();
    (
        StatusCode::CREATED,
        Json(json!({ "ok": true, "success": true, "data": { "id": id, "var_name": var_name, "description": description } })),
    )
}

async fn delete_credential(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let _ = conn.execute(
        "DELETE FROM api_credentials WHERE id = ?1 AND user_id = ?2",
        params![id, &user.id],
    );
    (StatusCode::OK, Json(json!({ "ok": true, "success": true })))
}

async fn list_environments(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Query(q): Query<FilterQuery>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let project = q.project_id.or(q.project).unwrap_or_default();
    let sql = if !project.is_empty() && project != "ALL" {
        "SELECT id, name, type, base_url, is_default, project_id, created_at
         FROM test_environments WHERE user_id = ?1 AND project_id = ?2 ORDER BY is_default DESC, id ASC"
    } else {
        "SELECT id, name, type, base_url, is_default, project_id, created_at
         FROM test_environments WHERE user_id = ?1 ORDER BY is_default DESC, id ASC"
    };
    let mut stmt = match conn.prepare(sql) {
        Ok(s) => s,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };
    let map_row = |r: &rusqlite::Row<'_>| {
        Ok(json!({
            "id": r.get::<_, i64>(0)?,
            "name": r.get::<_, String>(1)?,
            "type": r.get::<_, String>(2)?,
            "base_url": r.get::<_, String>(3)?,
            "is_default": r.get::<_, i64>(4)?,
            "project_id": r.get::<_, Option<String>>(5)?.unwrap_or_else(|| "site".to_string()),
            "created_at": r.get::<_, Option<String>>(6)?,
        }))
    };
    let rows: Vec<Value> = if !project.is_empty() && project != "ALL" {
        stmt.query_map(params![&user.id, project], map_row).ok().map(|i| i.filter_map(|x| x.ok()).collect()).unwrap_or_default()
    } else {
        stmt.query_map(params![&user.id], map_row).ok().map(|i| i.filter_map(|x| x.ok()).collect()).unwrap_or_default()
    };
    (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": rows })))
}

fn upsert_env(conn: &Connection, user_id: &str, id: Option<i64>, body: &Value) -> Result<Value, String> {
    let name = body.get("name").and_then(|v| v.as_str()).unwrap_or("").trim();
    let env_type = body.get("type").and_then(|v| v.as_str()).unwrap_or("LOCAL");
    let raw_url = body.get("base_url").and_then(|v| v.as_str()).unwrap_or("").trim().trim_end_matches('/');
    let clean_url = if !raw_url.is_empty() && !raw_url.starts_with("http://") && !raw_url.starts_with("https://") {
        format!("http://{raw_url}")
    } else {
        raw_url.to_string()
    };
    let project_id = body.get("project_id").and_then(|v| v.as_str()).unwrap_or("site");
    let is_default = if body.get("is_default").and_then(|v| v.as_i64()).unwrap_or(0) != 0 { 1 } else { 0 };
    if is_default == 1 {
        let _ = conn.execute(
            "UPDATE test_environments SET is_default = 0 WHERE user_id = ?1 AND project_id = ?2",
            params![user_id, project_id],
        );
    }
    let final_id = if let Some(eid) = id {
        conn.execute(
            "UPDATE test_environments SET name = ?1, type = ?2, base_url = ?3, is_default = ?4, project_id = ?5 WHERE id = ?6 AND user_id = ?7",
            params![name, env_type, clean_url, is_default, project_id, eid, user_id],
        )
        .map_err(|e| e.to_string())?;
        eid
    } else {
        conn.execute(
            "INSERT INTO test_environments (user_id, name, type, base_url, is_default, project_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![user_id, name, env_type, clean_url, is_default, project_id],
        )
        .map_err(|e| e.to_string())?;
        conn.last_insert_rowid()
    };
    Ok(json!({
        "id": final_id,
        "name": name,
        "type": env_type,
        "base_url": clean_url,
        "project_id": project_id
    }))
}

async fn save_environment(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let id = body.get("id").and_then(|v| v.as_i64());
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    match upsert_env(&conn, &user.id, id, &body) {
        Ok(data) => (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": data }))),
        Err(e) => err(StatusCode::BAD_REQUEST, e),
    }
}

async fn update_environment(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<i64>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    match upsert_env(&conn, &user.id, Some(id), &body) {
        Ok(data) => (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": data }))),
        Err(e) => err(StatusCode::BAD_REQUEST, e),
    }
}

async fn delete_environment(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let _ = conn.execute(
        "DELETE FROM test_environments WHERE id = ?1 AND user_id = ?2",
        params![id, &user.id],
    );
    (StatusCode::OK, Json(json!({ "ok": true, "success": true })))
}

fn resolve_auth_headers(
    conn: &Connection,
    user_id: &str,
    auth_type: &str,
    key_var: &str,
    header_name: &str,
) -> Result<(HeaderMap, bool), String> {
    let mut headers = HeaderMap::new();
    headers.insert(header::ACCEPT, HeaderValue::from_static("application/json"));
    let norm_type = auth_type.trim().to_uppercase();
    if norm_type.is_empty() || norm_type == "NONE" {
        return Ok((headers, false));
    }
    let norm_var = key_var.trim();
    let val: Option<String> = if !norm_var.is_empty() {
        conn.query_row(
            "SELECT key_value FROM api_credentials WHERE user_id = ?1 AND UPPER(var_name) = UPPER(?2)",
            params![user_id, norm_var],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .unwrap_or(None)
        .or_else(|| std::env::var(norm_var).ok())
    } else {
        None
    };

    let secret = match val {
        Some(v) if !v.trim().is_empty() => v.trim().to_string(),
        _ => {
            return Err(format!(
                "A variável de credencial \"{norm_var}\" não foi encontrada no banco SQLite."
            ))
        }
    };

    match norm_type.as_str() {
        "BASIC" => {
            let trimmed = secret.strip_prefix("Basic ").or_else(|| secret.strip_prefix("basic ")).unwrap_or(&secret).trim();
            let token = if trimmed.contains(':') { B64.encode(trimmed.as_bytes()) } else { trimmed.to_string() };
            if let Ok(hv) = HeaderValue::from_str(&format!("Basic {token}")) {
                headers.insert(header::AUTHORIZATION, hv);
            }
        }
        "BEARER" => {
            let trimmed = secret.strip_prefix("Bearer ").or_else(|| secret.strip_prefix("bearer ")).unwrap_or(&secret).trim();
            if let Ok(hv) = HeaderValue::from_str(&format!("Bearer {trimmed}")) {
                headers.insert(header::AUTHORIZATION, hv);
            }
        }
        "HEADER" => {
            let h_name = if header_name.trim().is_empty() { "Authorization" } else { header_name.trim() };
            if let (Ok(hn), Ok(hv)) = (HeaderName::from_bytes(h_name.as_bytes()), HeaderValue::from_str(&secret)) {
                headers.insert(hn, hv);
            }
        }
        _ => return Err(format!("Tipo de autenticação não suportado: {norm_type}")),
    }

    Ok((headers, true))
}

async fn proxy_get(
    State(state): State<Arc<ServerState>>,
    req_headers: HeaderMap,
    Query(q): Query<ProxyQuery>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &req_headers) {
        Ok(u) => u,
        Err(e) => return e.into_response(),
    };
    let connect = match q.connect {
        Some(c) if !c.is_empty() => c,
        _ => return (StatusCode::BAD_REQUEST, [(header::CONTENT_TYPE, "application/json".to_string())], json!({"success":false,"message":"Parâmetro connect ausente"}).to_string()).into_response(),
    };
    let decoded = match B64.decode(connect.as_bytes()) {
        Ok(b) => String::from_utf8_lossy(&b).to_string(),
        Err(e) => return (StatusCode::BAD_REQUEST, [(header::CONTENT_TYPE, "application/json".to_string())], json!({"success":false,"message":format!("Base64 inválido: {e}")}).to_string()).into_response(),
    };

    let auth_type = q.auth_type.or(q.type_alias).unwrap_or_else(|| "NONE".to_string());
    let key_var = q.key_var.or(q.key).unwrap_or_default();
    let header_name = q.header_name.unwrap_or_else(|| "Authorization".to_string());
    let timeout_ms = q.timeout.unwrap_or(10000);

    let headers = {
        let conn = match state.db.lock_conn() {
            Ok(c) => c,
            Err(e) => return (StatusCode::INTERNAL_SERVER_ERROR, [(header::CONTENT_TYPE, "application/json".to_string())], json!({"success":false,"message":e}).to_string()).into_response(),
        };
        match resolve_auth_headers(&conn, &user.id, &auth_type, &key_var, &header_name) {
            Ok((h, _)) => h,
            Err(_) => {
                let mut h = HeaderMap::new();
                h.insert(header::ACCEPT, HeaderValue::from_static("application/json"));
                h
            }
        }
    };

    let client = match reqwest::Client::builder().timeout(Duration::from_millis(timeout_ms)).build() {
        Ok(c) => c,
        Err(e) => return (StatusCode::INTERNAL_SERVER_ERROR, [(header::CONTENT_TYPE, "application/json".to_string())], json!({"success":false,"message":e.to_string()}).to_string()).into_response(),
    };

    match client.get(&decoded).headers(headers).send().await {
        Ok(resp) => {
            let status = StatusCode::from_u16(resp.status().as_u16()).unwrap_or(StatusCode::OK);
            let ct = resp
                .headers()
                .get(header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .unwrap_or("application/json; charset=utf-8")
                .to_string();
            let body = resp.text().await.unwrap_or_default();
            (status, [(header::CONTENT_TYPE, ct)], body).into_response()
        }
        Err(e) => {
            let status = if e.is_timeout() { StatusCode::GATEWAY_TIMEOUT } else { StatusCode::BAD_GATEWAY };
            (
                status,
                [(header::CONTENT_TYPE, "application/json".to_string())],
                json!({ "success": false, "message": format!("Erro ao consultar a API: {e}") }).to_string(),
            )
                .into_response()
        }
    }
}

fn merge_schemas(a: Value, b: Value) -> Value {
    let a_null = a.get("nullable").and_then(|v| v.as_bool()).unwrap_or(false);
    let b_null = b.get("nullable").and_then(|v| v.as_bool()).unwrap_or(false);
    let nullable = a_null || b_null;
    let a_req = a.get("required").and_then(|v| v.as_bool()).unwrap_or(true);
    let b_req = b.get("required").and_then(|v| v.as_bool()).unwrap_or(true);
    let required = a_req && b_req;

    let a_type = a.get("type").and_then(|v| v.as_str()).unwrap_or("any");
    let b_type = b.get("type").and_then(|v| v.as_str()).unwrap_or("any");

    if a_type == "any" && a_null && a.get("properties").is_none() && a.get("items").is_none() {
        let mut out = b;
        if let Some(m) = out.as_object_mut() {
            m.insert("nullable".to_string(), json!(true));
            m.insert("required".to_string(), json!(required));
        }
        return out;
    }
    if b_type == "any" && b_null && b.get("properties").is_none() && b.get("items").is_none() {
        let mut out = a;
        if let Some(m) = out.as_object_mut() {
            m.insert("nullable".to_string(), json!(true));
            m.insert("required".to_string(), json!(required));
        }
        return out;
    }

    if a_type == "object" && b_type == "object" {
        let props_a = a.get("properties").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        let props_b = b.get("properties").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        let mut keys: HashSet<String> = props_a.keys().cloned().collect();
        keys.extend(props_b.keys().cloned());
        let mut merged = Map::new();
        for k in keys {
            match (props_a.get(&k), props_b.get(&k)) {
                (Some(va), Some(vb)) => { merged.insert(k, merge_schemas(va.clone(), vb.clone())); }
                (Some(va), None) => {
                    let mut c = va.clone();
                    if let Some(m) = c.as_object_mut() { m.insert("required".to_string(), json!(false)); }
                    merged.insert(k, c);
                }
                (None, Some(vb)) => {
                    let mut c = vb.clone();
                    if let Some(m) = c.as_object_mut() { m.insert("required".to_string(), json!(false)); }
                    merged.insert(k, c);
                }
                _ => {}
            }
        }
        let mut out = Map::new();
        out.insert("type".to_string(), json!("object"));
        out.insert("properties".to_string(), Value::Object(merged));
        if nullable { out.insert("nullable".to_string(), json!(true)); }
        out.insert("required".to_string(), json!(required));
        return Value::Object(out);
    }

    if a_type == "array" && b_type == "array" {
        let items = match (a.get("items"), b.get("items")) {
            (Some(ia), Some(ib)) => merge_schemas(ia.clone(), ib.clone()),
            (Some(ia), None) => ia.clone(),
            (None, Some(ib)) => ib.clone(),
            _ => json!({ "type": "object", "properties": {} }),
        };
        let mut out = Map::new();
        out.insert("type".to_string(), json!("array"));
        out.insert("items".to_string(), items);
        if nullable { out.insert("nullable".to_string(), json!(true)); }
        out.insert("required".to_string(), json!(required));
        return Value::Object(out);
    }

    let final_type = if (a_type == "integer" && b_type == "number") || (a_type == "number" && b_type == "integer") {
        "number"
    } else if a_type == b_type {
        a_type
    } else {
        "any"
    };
    let mut out = Map::new();
    out.insert("type".to_string(), json!(final_type));
    if nullable { out.insert("nullable".to_string(), json!(true)); }
    out.insert("required".to_string(), json!(required));
    Value::Object(out)
}

fn infer_json_schema(val: &Value) -> Value {
    match val {
        Value::Null => json!({ "type": "any", "nullable": true }),
        Value::Bool(_) => json!({ "type": "boolean" }),
        Value::Number(n) => {
            if n.is_i64() || n.is_u64() {
                json!({ "type": "integer" })
            } else {
                json!({ "type": "number" })
            }
        }
        Value::String(_) => json!({ "type": "string" }),
        Value::Array(arr) => {
            if arr.is_empty() {
                return json!({ "type": "array", "items": { "type": "object", "properties": {} } });
            }
            let limit = arr.len().min(100);
            let mut merged = infer_json_schema(&arr[0]);
            for item in &arr[1..limit] {
                merged = merge_schemas(merged, infer_json_schema(item));
            }
            json!({ "type": "array", "items": merged })
        }
        Value::Object(map) => {
            let mut props = Map::new();
            for (k, v) in map {
                let mut sub = infer_json_schema(v);
                if let Some(m) = sub.as_object_mut() {
                    m.insert("required".to_string(), json!(true));
                }
                props.insert(k.clone(), sub);
            }
            json!({ "type": "object", "properties": Value::Object(props) })
        }
    }
}

async fn infer_schema(
    State(state): State<Arc<ServerState>>,
    req_headers: HeaderMap,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &req_headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let target_url = match body.get("targetUrl").and_then(|v| v.as_str()) {
        Some(u) if !u.trim().is_empty() => u.trim().to_string(),
        _ => return err(StatusCode::BAD_REQUEST, "URL de destino não informada"),
    };
    let auth_type = body.get("authType").and_then(|v| v.as_str()).unwrap_or("NONE").to_string();
    let key_var = body.get("keyVar").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let header_name = body.get("headerName").and_then(|v| v.as_str()).unwrap_or("Authorization").to_string();
    let timeout_ms = body.get("timeoutMs").and_then(|v| v.as_u64()).unwrap_or(10000);

    let (headers, auth_applied) = {
        let conn = match state.db.lock_conn() {
            Ok(c) => c,
            Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
        };
        match resolve_auth_headers(&conn, &user.id, &auth_type, &key_var, &header_name) {
            Ok(res) => res,
            Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "success": false, "authError": true, "message": msg }))),
        }
    };

    let client = match reqwest::Client::builder().timeout(Duration::from_millis(timeout_ms)).build() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };

    let resp = match client.get(&target_url).headers(headers).send().await {
        Ok(r) => r,
        Err(e) => {
            let status = if e.is_timeout() { StatusCode::GATEWAY_TIMEOUT } else { StatusCode::BAD_GATEWAY };
            return err(status, format!("Falha ao conectar à URL de destino: {e}"));
        }
    };

    let status_u16 = resp.status().as_u16();
    let ok = resp.status().is_success();
    let raw_text = resp.text().await.unwrap_or_default();
    let parsed: Option<Value> = serde_json::from_str(&raw_text).ok();

    if !ok {
        return (
            StatusCode::from_u16(status_u16).unwrap_or(StatusCode::BAD_GATEWAY),
            Json(json!({
                "ok": false,
                "success": false,
                "status": status_u16,
                "authApplied": auth_applied,
                "message": format!("A API de destino retornou status {status_u16}.")
            })),
        );
    }

    match parsed {
        Some(val) => {
            let inferred = infer_json_schema(&val);
            (
                StatusCode::OK,
                Json(json!({
                    "ok": true,
                    "success": true,
                    "status": status_u16,
                    "authApplied": auth_applied,
                    "authType": auth_type,
                    "rawSample": val,
                    "inferredSchema": inferred
                })),
            )
        }
        None => err(StatusCode::UNPROCESSABLE_ENTITY, "A resposta não é um JSON válido para inferência."),
    }
}

async fn list_runs(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Query(q): Query<FilterQuery>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let project = q.project_id.or(q.project).unwrap_or_default();
    let server = q.server_type.unwrap_or_default().to_uppercase();
    let limit = q.limit.unwrap_or(50).clamp(1, 200);
    let offset = q.offset.unwrap_or(0).max(0);

    let mut conds = vec!["user_id = ?1".to_string()];
    let mut bind_vals: Vec<String> = vec![user.id.clone()];
    if !project.is_empty() && project != "ALL" {
        conds.push(format!("project_id = ?{}", bind_vals.len() + 1));
        bind_vals.push(project);
    }
    if !server.is_empty() && server != "ALL" {
        conds.push(format!("server_type = ?{}", bind_vals.len() + 1));
        bind_vals.push(server);
    }
    let where_clause = format!("WHERE {}", conds.join(" AND "));
    let sql = format!(
        "SELECT id, module_id, module_name, module_type, server_type, server_host, project_id,
                status, passed_count, warning_count, failed_count, duration_ms, created_at
         FROM test_runs {where_clause} ORDER BY id DESC LIMIT {limit} OFFSET {offset}"
    );
    let mut stmt = match conn.prepare(&sql) {
        Ok(s) => s,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };
    let params_refs: Vec<&dyn rusqlite::ToSql> = bind_vals.iter().map(|s| s as &dyn rusqlite::ToSql).collect();
    let rows: Vec<Value> = stmt
        .query_map(params_refs.as_slice(), |r| {
            Ok(json!({
                "id": r.get::<_, i64>(0)?,
                "module_id": r.get::<_, String>(1)?,
                "module_name": r.get::<_, String>(2)?,
                "module_type": r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                "server_type": r.get::<_, Option<String>>(4)?.unwrap_or_else(|| "LOCAL".to_string()),
                "server_host": r.get::<_, Option<String>>(5)?.unwrap_or_default(),
                "project_id": r.get::<_, Option<String>>(6)?.unwrap_or_else(|| "site".to_string()),
                "status": r.get::<_, String>(7)?,
                "passed_count": r.get::<_, i64>(8)?,
                "warning_count": r.get::<_, i64>(9)?,
                "failed_count": r.get::<_, i64>(10)?,
                "duration_ms": r.get::<_, i64>(11)?,
                "created_at": r.get::<_, Option<String>>(12)?,
            }))
        })
        .ok()
        .map(|it| it.filter_map(|x| x.ok()).collect())
        .unwrap_or_default();
    (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": rows })))
}

async fn get_run_by_id(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let found = conn
        .query_row(
            "SELECT id, module_id, module_name, module_type, server_type, server_host, project_id,
                    status, passed_count, warning_count, failed_count, duration_ms, logs_json, created_at
             FROM test_runs WHERE id = ?1 AND user_id = ?2",
            params![id, &user.id],
            |r| {
                let logs_raw: String = r.get(12)?;
                let logs: Value = serde_json::from_str(&logs_raw).unwrap_or_else(|_| json!([]));
                Ok(json!({
                    "id": r.get::<_, i64>(0)?,
                    "module_id": r.get::<_, String>(1)?,
                    "module_name": r.get::<_, String>(2)?,
                    "module_type": r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                    "server_type": r.get::<_, Option<String>>(4)?.unwrap_or_else(|| "LOCAL".to_string()),
                    "server_host": r.get::<_, Option<String>>(5)?.unwrap_or_default(),
                    "project_id": r.get::<_, Option<String>>(6)?.unwrap_or_else(|| "site".to_string()),
                    "status": r.get::<_, String>(7)?,
                    "passed_count": r.get::<_, i64>(8)?,
                    "warning_count": r.get::<_, i64>(9)?,
                    "failed_count": r.get::<_, i64>(10)?,
                    "duration_ms": r.get::<_, i64>(11)?,
                    "logs": logs,
                    "created_at": r.get::<_, Option<String>>(13)?,
                }))
            },
        )
        .optional()
        .unwrap_or(None);
    match found {
        Some(run) => (StatusCode::OK, Json(json!({ "ok": true, "success": true, "data": run }))),
        None => err(StatusCode::NOT_FOUND, "Execução de teste não encontrada"),
    }
}

async fn save_run(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(b): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let module_id = b.get("moduleId").and_then(|v| v.as_str()).unwrap_or("unknown");
    let module_name = b.get("moduleName").and_then(|v| v.as_str()).unwrap_or("Módulo");
    let module_type = b.get("moduleType").and_then(|v| v.as_str()).unwrap_or("");
    let server_type = b.get("serverType").and_then(|v| v.as_str()).unwrap_or("LOCAL").to_uppercase();
    let server_host = b.get("serverHost").and_then(|v| v.as_str()).unwrap_or("http://localhost:3000");
    let project_id = b.get("projectId").or_else(|| b.get("project_id")).and_then(|v| v.as_str()).unwrap_or("site");
    let status = b.get("status").and_then(|v| v.as_str()).unwrap_or("passed");
    let passed = b.get("passedCount").and_then(|v| v.as_i64()).unwrap_or(0);
    let warning = b.get("warningCount").and_then(|v| v.as_i64()).unwrap_or(0);
    let failed = b.get("failedCount").and_then(|v| v.as_i64()).unwrap_or(0);
    let duration = b.get("durationMs").and_then(|v| v.as_i64()).unwrap_or(0);
    let logs = b.get("logs").map(|v| v.to_string()).unwrap_or_else(|| "[]".to_string());

    if let Err(e) = conn.execute(
        "INSERT INTO test_runs (
            user_id, module_id, module_name, module_type, server_type, server_host, project_id,
            status, passed_count, warning_count, failed_count, duration_ms, logs_json
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![&user.id, module_id, module_name, module_type, server_type, server_host, project_id, status, passed, warning, failed, duration, logs],
    ) {
        return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }
    let id = conn.last_insert_rowid();
    (StatusCode::CREATED, Json(json!({ "ok": true, "success": true, "data": { "id": id, "success": true } })))
}

async fn clear_runs(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Query(q): Query<FilterQuery>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let project = q.project_id.or(q.project).unwrap_or_default();
    let server = q.server_type.unwrap_or_default().to_uppercase();
    let mut conds = vec!["user_id = ?1".to_string()];
    let mut bind_vals: Vec<String> = vec![user.id.clone()];
    if !project.is_empty() && project != "ALL" {
        conds.push(format!("project_id = ?{}", bind_vals.len() + 1));
        bind_vals.push(project);
    }
    if !server.is_empty() && server != "ALL" {
        conds.push(format!("server_type = ?{}", bind_vals.len() + 1));
        bind_vals.push(server);
    }
    let sql = format!("DELETE FROM test_runs WHERE {}", conds.join(" AND "));
    let params_refs: Vec<&dyn rusqlite::ToSql> = bind_vals.iter().map(|s| s as &dyn rusqlite::ToSql).collect();
    let _ = conn.execute(&sql, params_refs.as_slice());
    (StatusCode::OK, Json(json!({ "ok": true, "success": true })))
}

async fn get_statistics(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Query(q): Query<FilterQuery>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let project = q.project_id.or(q.project).unwrap_or_default();
    let server = q.server_type.unwrap_or_default().to_uppercase();
    let mut conds = vec!["user_id = ?1".to_string()];
    let mut bind_vals: Vec<String> = vec![user.id.clone()];
    if !project.is_empty() && project != "ALL" {
        conds.push(format!("project_id = ?{}", bind_vals.len() + 1));
        bind_vals.push(project);
    }
    if !server.is_empty() && server != "ALL" {
        conds.push(format!("server_type = ?{}", bind_vals.len() + 1));
        bind_vals.push(server);
    }
    let where_clause = format!("WHERE {}", conds.join(" AND "));
    let params_refs: Vec<&dyn rusqlite::ToSql> = bind_vals.iter().map(|s| s as &dyn rusqlite::ToSql).collect();

    let summary_sql = format!(
        "SELECT COUNT(*),
                COALESCE(SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'warning' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0),
                COALESCE(ROUND(AVG(duration_ms), 1), 0),
                COALESCE(MIN(duration_ms), 0),
                COALESCE(MAX(duration_ms), 0)
         FROM test_runs {where_clause}"
    );
    let summary = conn
        .query_row(&summary_sql, params_refs.as_slice(), |r| {
            let total: i64 = r.get(0)?;
            let passed: i64 = r.get(1)?;
            let rate = if total > 0 { ((passed as f64 / total as f64) * 1000.0).round() / 10.0 } else { 0.0 };
            Ok(json!({
                "total_runs": total,
                "passed_runs": passed,
                "warning_runs": r.get::<_, i64>(2)?,
                "failed_runs": r.get::<_, i64>(3)?,
                "avg_duration": r.get::<_, f64>(4)?,
                "min_duration": r.get::<_, i64>(5)?,
                "max_duration": r.get::<_, i64>(6)?,
                "success_rate": rate
            }))
        })
        .unwrap_or_else(|_| json!({ "total_runs": 0, "passed_runs": 0, "warning_runs": 0, "failed_runs": 0, "avg_duration": 0, "min_duration": 0, "max_duration": 0, "success_rate": 0 }));

    let by_svc_sql = format!(
        "SELECT module_id, module_name, module_type, COUNT(*),
                COALESCE(SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'warning' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0),
                COALESCE(ROUND(AVG(duration_ms), 1), 0),
                COALESCE(MIN(duration_ms), 0),
                COALESCE(MAX(duration_ms), 0)
         FROM test_runs {where_clause}
         GROUP BY module_id, module_name, module_type
         ORDER BY COUNT(*) DESC, module_name ASC"
    );
    let mut svc_stmt = match conn.prepare(&by_svc_sql) {
        Ok(s) => s,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };
    let services: Vec<Value> = svc_stmt
        .query_map(params_refs.as_slice(), |r| {
            let total: i64 = r.get(3)?;
            let passed: i64 = r.get(4)?;
            let rate = if total > 0 { ((passed as f64 / total as f64) * 1000.0).round() / 10.0 } else { 0.0 };
            Ok(json!({
                "module_id": r.get::<_, String>(0)?,
                "module_name": r.get::<_, String>(1)?,
                "module_type": r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                "runs_count": total,
                "passed_count": passed,
                "warning_count": r.get::<_, i64>(5)?,
                "failed_count": r.get::<_, i64>(6)?,
                "avg_duration": r.get::<_, f64>(7)?,
                "min_duration": r.get::<_, i64>(8)?,
                "max_duration": r.get::<_, i64>(9)?,
                "success_rate": rate
            }))
        })
        .ok()
        .map(|it| it.filter_map(|x| x.ok()).collect())
        .unwrap_or_default();

    let timeline_sql = format!(
        "SELECT id, module_name, module_type, server_type, server_host, status, duration_ms, created_at
         FROM test_runs {where_clause} ORDER BY id ASC LIMIT 50"
    );
    let mut tl_stmt = match conn.prepare(&timeline_sql) {
        Ok(s) => s,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };
    let timeline: Vec<Value> = tl_stmt
        .query_map(params_refs.as_slice(), |r| {
            Ok(json!({
                "id": r.get::<_, i64>(0)?,
                "module_name": r.get::<_, String>(1)?,
                "module_type": r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                "server_type": r.get::<_, Option<String>>(3)?.unwrap_or_else(|| "LOCAL".to_string()),
                "server_host": r.get::<_, Option<String>>(4)?.unwrap_or_default(),
                "status": r.get::<_, String>(5)?,
                "duration_ms": r.get::<_, i64>(6)?,
                "created_at": r.get::<_, Option<String>>(7)?,
            }))
        })
        .ok()
        .map(|it| it.filter_map(|x| x.ok()).collect())
        .unwrap_or_default();

    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "success": true,
            "data": { "summary": summary, "services": services, "timeline": timeline }
        })),
    )
}
