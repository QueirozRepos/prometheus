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
        .route("/api/db/tables/:name", get(query_table));

    let with_auth = attach_auth_routes(base);
    let with_tests = crate::tests_api::attach_tests_routes(with_auth);
    crate::manager_api::attach_manager_routes(with_tests)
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
