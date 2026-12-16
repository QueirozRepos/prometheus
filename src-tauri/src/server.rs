use crate::auth::{attach_auth_routes, require_auth_user};
use crate::db::{CreatePluginInput, Database, SyncPluginInput, UpdatePluginInput};
use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post, put},
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use tower_http::cors::CorsLayer;

pub struct ServerState {
    pub db: Arc<Database>,
    pub port: u16,
    pub started_at: DateTime<Utc>,
    pub engine: &'static str,
}

#[derive(Deserialize)]
struct SyncPayload {
    plugins: Vec<SyncPluginInput>,
}

#[derive(Deserialize)]
struct KvPayload {
    value: Value,
}

#[derive(Deserialize)]
struct TableQuery {
    limit: Option<i64>,
}

fn err_response(status: StatusCode, msg: impl Into<String>) -> (StatusCode, Json<Value>) {
    (
        status,
        Json(json!({
            "ok": false,
            "error": msg.into()
        })),
    )
}

pub fn build_router(state: Arc<ServerState>) -> Router {
    let base = Router::new()
        .route("/api/health", get(health))
        .route("/api/plugins", get(list_plugins).post(create_plugin))
        .route("/api/plugins/sync", post(sync_plugins))
        .route(
            "/api/plugins/:id",
            get(get_plugin).patch(update_plugin).delete(delete_plugin),
        )
        .route("/api/plugins/:id/open", post(open_plugin))
        .route("/api/plugins/:id/kv", get(list_plugin_kv))
        .route(
            "/api/plugins/:id/kv/:key",
            put(put_plugin_kv).delete(delete_plugin_kv),
        )
        .route("/api/settings", get(get_settings))
        .route("/api/settings/:key", put(put_setting))
        .route("/api/db/tables", get(list_tables))
        .route("/api/db/tables/:name", get(query_table))
        .route("/api/db/sync/config", get(get_sync_config).put(put_sync_config))
        .route("/api/db/sync/test", post(test_sync_connection))
        .route("/api/db/sync/now", post(trigger_sync_now))
        .route("/api/db/sync/status", get(get_sync_status))
        .route("/api/db/backups", get(list_db_backups))
        .route("/api/db/backups/restore", post(restore_db_backup))
        .route(
            "/api/db/prelogin/import",
            post(prelogin_import_db).layer(axum::extract::DefaultBodyLimit::max(64 * 1024 * 1024)),
        )
        .route("/api/db/prelogin/turso/test", post(prelogin_test_turso))
        .route("/api/db/prelogin/turso/connect", post(prelogin_connect_turso));

    let with_auth = attach_auth_routes(base);
    let with_tests = crate::tests_api::attach_tests_routes(with_auth);
    crate::manager_api::attach_manager_routes(with_tests)
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            auto_push_turso_middleware,
        ))
        .layer(CorsLayer::permissive())
        .with_state(state)
}

async fn health(State(state): State<Arc<ServerState>>) -> impl IntoResponse {
    let tables = state.db.list_tables(None).unwrap_or_default();
    let plugins_count = state.db.count_all_plugins().unwrap_or(0);
    let uptime_seconds = (Utc::now() - state.started_at).num_seconds().max(0);

    Json(json!({
        "ok": true,
        "status": "online",
        "version": env!("CARGO_PKG_VERSION"),
        "engine": state.engine,
        "host": "127.0.0.1",
        "port": state.port,
        "url": format!("http://127.0.0.1:{}", state.port),
        "dbPath": state.db.path_string(),
        "capabilities": ["plugins", "tests", "manager", "auth"],
        "uptimeSeconds": uptime_seconds,
        "pluginsCount": plugins_count,
        "tables": tables,
        "timestamp": Utc::now().to_rfc3339()
    }))
}

async fn list_plugins(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.list_plugins(&user.id) {
        Ok(plugins) => (StatusCode::OK, Json(json!({ "ok": true, "plugins": plugins }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_plugin(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.get_plugin(&id, &user.id) {
        Ok(Some(plugin)) => (StatusCode::OK, Json(json!({ "ok": true, "plugin": plugin }))),
        Ok(None) => err_response(StatusCode::NOT_FOUND, "Plugin não encontrado"),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn sync_plugins(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(payload): Json<SyncPayload>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.sync_builtin_plugins(&user.id, payload.plugins) {
        Ok(plugins) => (StatusCode::OK, Json(json!({ "ok": true, "plugins": plugins }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn create_plugin(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(input): Json<CreatePluginInput>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.create_plugin(&user.id, input) {
        Ok(plugin) => (StatusCode::CREATED, Json(json!({ "ok": true, "plugin": plugin }))),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn update_plugin(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(patch): Json<UpdatePluginInput>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.update_plugin(&id, &user.id, patch) {
        Ok(Some(plugin)) => (StatusCode::OK, Json(json!({ "ok": true, "plugin": plugin }))),
        Ok(None) => err_response(StatusCode::NOT_FOUND, "Plugin não encontrado"),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn open_plugin(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.record_plugin_open(&id, &user.id) {
        Ok(Some(plugin)) => (StatusCode::OK, Json(json!({ "ok": true, "plugin": plugin }))),
        Ok(None) => err_response(StatusCode::NOT_FOUND, "Plugin não encontrado"),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn delete_plugin(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.delete_plugin(&id, &user.id) {
        Ok(Ok(true)) => (StatusCode::OK, Json(json!({ "ok": true, "deleted": id }))),
        Ok(Ok(false)) => err_response(StatusCode::NOT_FOUND, "Plugin não encontrado"),
        Ok(Err(msg)) => err_response(StatusCode::FORBIDDEN, msg),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn list_plugin_kv(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.list_plugin_kv(&id, &user.id) {
        Ok(items) => (StatusCode::OK, Json(json!({ "ok": true, "items": items }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn put_plugin_kv(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path((id, key)): Path<(String, String)>,
    Json(payload): Json<KvPayload>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.put_plugin_kv(&id, &user.id, &key, payload.value) {
        Ok(item) => (StatusCode::OK, Json(json!({ "ok": true, "item": item }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn delete_plugin_kv(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path((id, key)): Path<(String, String)>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.delete_plugin_kv(&id, &user.id, &key) {
        Ok(deleted) => (StatusCode::OK, Json(json!({ "ok": true, "deleted": deleted }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_settings(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.get_settings(&user.id) {
        Ok(settings) => (StatusCode::OK, Json(json!({ "ok": true, "settings": settings }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn put_setting(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(key): Path<String>,
    Json(payload): Json<KvPayload>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.put_setting(&user.id, &key, payload.value) {
        Ok(()) => (StatusCode::OK, Json(json!({ "ok": true, "key": key }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn list_tables(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    match state.db.list_tables(Some(&user.id)) {
        Ok(tables) => (StatusCode::OK, Json(json!({ "ok": true, "tables": tables }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn query_table(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(name): Path<String>,
    Query(params): Query<TableQuery>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(err) => return err,
    };
    let limit = params.limit.unwrap_or(50);
    match state.db.query_table(&name, limit, &user.id) {
        Ok(Ok(Some(data))) => (StatusCode::OK, Json(json!({ "ok": true, "data": data }))),
        Ok(Ok(None)) => err_response(StatusCode::NOT_FOUND, "Tabela não encontrada"),
        Ok(Err(msg)) => err_response(StatusCode::FORBIDDEN, msg),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TursoConfigPayload {
    enabled: bool,
    url: String,
    auth_token: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TursoTestPayload {
    url: String,
    auth_token: Option<String>,
}

async fn auto_push_turso_middleware(
    State(state): State<Arc<ServerState>>,
    req: axum::extract::Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    let method = req.method().clone();
    let path = req.uri().path().to_string();
    let response = next.run(req).await;

    if matches!(
        method,
        axum::http::Method::POST
            | axum::http::Method::PUT
            | axum::http::Method::PATCH
            | axum::http::Method::DELETE
    ) && !path.starts_with("/api/db/sync/")
        && response.status().is_success()
    {
        let db = state.db.clone();
        tokio::spawn(async move {
            if let Ok(cfg) = crate::turso_sync::load_config(&db) {
                if cfg.enabled && !cfg.url.trim().is_empty() {
                    let _ = crate::turso_sync::push_outbox(&db).await;
                }
            }
        });
    }

    response
}

async fn get_sync_config(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if let Err(err) = require_auth_user(&state, &headers) {
        return err;
    }
    match crate::turso_sync::get_public_config(&state.db) {
        Ok(config) => (StatusCode::OK, Json(json!({ "ok": true, "config": config }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_sync_status(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if let Err(err) = require_auth_user(&state, &headers) {
        return err;
    }
    match crate::turso_sync::get_public_config(&state.db) {
        Ok(config) => (StatusCode::OK, Json(json!({ "ok": true, "status": config }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn test_sync_connection(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(payload): Json<TursoTestPayload>,
) -> impl IntoResponse {
    if let Err(err) = require_auth_user(&state, &headers) {
        return err;
    }
    let stored = crate::turso_sync::load_config(&state.db).ok();
    let token = payload
        .auth_token
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| stored.map(|s| s.auth_token))
        .unwrap_or_default();

    match crate::turso_sync::test_connection(&payload.url, &token).await {
        Ok(latency_ms) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "latencyMs": latency_ms })),
        ),
        Err(e) => err_response(StatusCode::BAD_GATEWAY, e),
    }
}

async fn put_sync_config(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(payload): Json<TursoConfigPayload>,
) -> impl IntoResponse {
    if let Err(err) = require_auth_user(&state, &headers) {
        return err;
    }

    if payload.enabled {
        if let Err(e) = crate::turso_sync::normalize_turso_http_url(&payload.url) {
            return err_response(StatusCode::BAD_REQUEST, e);
        }
    }

    if let Err(e) = crate::turso_sync::save_config(
        &state.db,
        payload.enabled,
        &payload.url,
        payload.auth_token.as_deref(),
    ) {
        return err_response(StatusCode::INTERNAL_SERVER_ERROR, e);
    }

    let sync_result = if payload.enabled {
        match crate::turso_sync::sync_now(&state.db).await {
            Ok(res) => Some(json!(res)),
            Err(e) => {
                // Config is saved; return error details so user knows offline/auth issue
                let cfg = crate::turso_sync::get_public_config(&state.db).ok();
                return (
                    StatusCode::BAD_GATEWAY,
                    Json(json!({
                        "ok": false,
                        "error": e,
                        "config": cfg
                    })),
                );
            }
        }
    } else {
        None
    };

    match crate::turso_sync::get_public_config(&state.db) {
        Ok(config) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "config": config,
                "syncResult": sync_result
            })),
        ),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn trigger_sync_now(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if let Err(err) = require_auth_user(&state, &headers) {
        return err;
    }
    match crate::turso_sync::sync_now(&state.db).await {
        Ok(res) => {
            let config = crate::turso_sync::get_public_config(&state.db).ok();
            (
                StatusCode::OK,
                Json(json!({ "ok": true, "syncResult": res, "config": config })),
            )
        }
        Err(e) => err_response(StatusCode::BAD_GATEWAY, e),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreloginImportPayload {
    file_base64: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RestoreBackupPayload {
    name: String,
}

async fn prelogin_import_db(
    State(state): State<Arc<ServerState>>,
    Json(payload): Json<PreloginImportPayload>,
) -> impl IntoResponse {
    use base64::Engine as _;

    let trimmed = payload.file_base64.trim();
    let raw_b64 = trimmed
        .split_once(',')
        .map(|(_, after)| after)
        .unwrap_or(trimmed);

    let bytes = match base64::engine::general_purpose::STANDARD.decode(raw_b64) {
        Ok(b) => b,
        Err(e) => {
            return err_response(
                StatusCode::BAD_REQUEST,
                format!("Falha ao decodificar arquivo .db: {e}"),
            )
        }
    };

    match state.db.import_database_bytes(&bytes, "before-import") {
        Ok(backup) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "backup": backup,
                "message": "Banco SQLite importado com sucesso."
            })),
        ),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}

async fn prelogin_test_turso(Json(payload): Json<TursoTestPayload>) -> impl IntoResponse {
    let token = payload
        .auth_token
        .as_deref()
        .map(str::trim)
        .unwrap_or_default();

    match crate::turso_sync::test_connection(&payload.url, token).await {
        Ok(latency_ms) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "latencyMs": latency_ms })),
        ),
        Err(e) => err_response(StatusCode::BAD_GATEWAY, e),
    }
}

async fn prelogin_connect_turso(
    State(state): State<Arc<ServerState>>,
    Json(payload): Json<TursoTestPayload>,
) -> impl IntoResponse {
    if let Err(e) = crate::turso_sync::normalize_turso_http_url(&payload.url) {
        return err_response(StatusCode::BAD_REQUEST, e);
    }

    let backup = state.db.create_backup("before-turso-connect").ok().flatten();

    if let Err(e) = crate::turso_sync::save_config(
        &state.db,
        true,
        &payload.url,
        payload.auth_token.as_deref(),
    ) {
        return err_response(StatusCode::INTERNAL_SERVER_ERROR, e);
    }

    match crate::turso_sync::sync_now(&state.db).await {
        Ok(res) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "backup": backup,
                "syncResult": res
            })),
        ),
        Err(e) => err_response(StatusCode::BAD_GATEWAY, e),
    }
}

async fn list_db_backups(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if let Err(err) = require_auth_user(&state, &headers) {
        return err;
    }
    match state.db.list_backups() {
        Ok(backups) => (StatusCode::OK, Json(json!({ "ok": true, "backups": backups }))),
        Err(e) => err_response(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn restore_db_backup(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(payload): Json<RestoreBackupPayload>,
) -> impl IntoResponse {
    if let Err(err) = require_auth_user(&state, &headers) {
        return err;
    }
    match state.db.restore_backup(&payload.name) {
        Ok(backup) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "backup": backup,
                "message": "Backup restaurado com sucesso."
            })),
        ),
        Err(e) => err_response(StatusCode::BAD_REQUEST, e),
    }
}
