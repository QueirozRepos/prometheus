mod auth;
mod db;
mod manager_api;
mod server;
mod tests_api;

use chrono::Utc;
use db::Database;
use serde::Serialize;
use server::{build_router, ServerState};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{Manager, State};

const DEFAULT_PORT: u16 = 47821;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TauriServerInfo {
    pub url: String,
    pub host: String,
    pub port: u16,
    pub db_path: String,
    pub engine: String,
}

#[tauri::command]
fn get_server_info(state: State<'_, TauriServerInfo>) -> TauriServerInfo {
    state.inner().clone()
}

fn resolve_db_path(app: &tauri::App) -> PathBuf {
    if cfg!(debug_assertions) {
        if let Ok(cwd) = std::env::current_dir() {
            // When running `tauri dev`, cwd may be `src-tauri` or the project root
            let base = if cwd.ends_with("src-tauri") {
                cwd.parent().unwrap_or(&cwd).to_path_buf()
            } else {
                cwd
            };
            return base.join("data").join("prometheus.db");
        }
    }

    app.path()
        .data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("prometheus")
        .join("prometheus.db")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let db_path = resolve_db_path(app);
            let db = Arc::new(
                Database::open(&db_path).expect("Falha crítica ao inicializar banco SQLite local"),
            );

            let std_listener = TcpListener::bind(("127.0.0.1", DEFAULT_PORT))
                .or_else(|_| TcpListener::bind(("127.0.0.1", 0)))
                .expect("Falha ao abrir porta TCP para o servidor local");

            std_listener
                .set_nonblocking(true)
                .expect("Falha ao configurar TcpListener non-blocking");

            let port = std_listener
                .local_addr()
                .expect("Falha ao ler porta local")
                .port();

            let info = TauriServerInfo {
                url: format!("http://127.0.0.1:{port}"),
                host: "127.0.0.1".to_string(),
                port,
                db_path: db.path_string(),
                engine: "tauri-axum-rusqlite".to_string(),
            };

            app.manage(info);

            let state = Arc::new(ServerState {
                db,
                port,
                started_at: Utc::now(),
                engine: "tauri-axum-rusqlite",
            });

            let router = build_router(state);

            tauri::async_runtime::spawn(async move {
                let listener = tokio::net::TcpListener::from_std(std_listener)
                    .expect("Falha ao converter TcpListener para Tokio");
                println!("[Prometheus] Servidor local ativo em http://127.0.0.1:{port}");
                if let Err(err) = axum::serve(listener, router).await {
                    eprintln!("[Prometheus] Erro no servidor local: {err}");
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_server_info])
        .run(tauri::generate_context!())
        .expect("Erro ao executar aplicativo Tauri Prometheus");
}
