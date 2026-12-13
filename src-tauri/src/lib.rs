mod auth;
mod db;
mod manager_api;
mod server;
mod tests_api;
mod turso_sync;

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

fn validate_http_url(url: &str) -> Result<&str, String> {
    let trimmed = url.trim();
    if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
        Ok(trimmed)
    } else {
        Err("URL inválida: apenas protocolos http/https são permitidos.".to_string())
    }
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let valid_url = validate_http_url(&url)?;

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", valid_url])
            .spawn()
            .map_err(|e| format!("Falha ao abrir navegador: {e}"))?;
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(valid_url)
            .spawn()
            .map_err(|e| format!("Falha ao abrir navegador: {e}"))?;
    }

    #[cfg(target_os = "android")]
    {
        std::process::Command::new("am")
            .args(["start", "-a", "android.intent.action.VIEW", "-d", valid_url])
            .spawn()
            .map_err(|e| format!("Falha ao abrir navegador no Android: {e}"))?;
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "android")))]
    {
        std::process::Command::new("xdg-open")
            .arg(valid_url)
            .spawn()
            .map_err(|e| format!("Falha ao abrir navegador: {e}"))?;
    }

    Ok(())
}

#[tauri::command]
async fn install_update(
    app: tauri::AppHandle,
    download_url: String,
    version: String,
) -> Result<(), String> {
    let valid_url = validate_http_url(&download_url)?;

    let client = reqwest::Client::builder()
        .user_agent("Prometheus-Updater")
        .build()
        .map_err(|e| format!("Erro ao inicializar cliente HTTP: {e}"))?;

    let response = client
        .get(valid_url)
        .send()
        .await
        .map_err(|e| format!("Falha ao baixar atualização: {e}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "Servidor retornou erro HTTP {} ao baixar o instalador.",
            response.status()
        ));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("Falha ao ler arquivo de atualização: {e}"))?;

    let safe_version: String = version
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_')
        .collect();
    let version_tag = if safe_version.is_empty() {
        "latest".to_string()
    } else {
        safe_version
    };

    let lower_url = valid_url.to_lowercase();
    let ext = if lower_url.ends_with(".msi") {
        ".msi"
    } else if lower_url.ends_with(".deb") {
        ".deb"
    } else if lower_url.ends_with(".appimage") {
        ".AppImage"
    } else {
        ".exe"
    };

    let installer_path = std::env::temp_dir().join(format!("Prometheus-Setup-{version_tag}{ext}"));
    std::fs::write(&installer_path, &bytes)
        .map_err(|e| format!("Falha ao salvar instalador temporário: {e}"))?;

    #[cfg(target_os = "windows")]
    {
        if ext == ".msi" {
            let path_str = installer_path.to_string_lossy().to_string();
            std::process::Command::new("msiexec")
                .args(["/i", &path_str])
                .spawn()
                .map_err(|e| format!("Falha ao iniciar instalador MSI: {e}"))?;
        } else {
            std::process::Command::new(&installer_path)
                .spawn()
                .map_err(|e| format!("Falha ao iniciar instalador: {e}"))?;
        }
    }

    #[cfg(target_os = "linux")]
    {
        if ext == ".AppImage" {
            use std::os::unix::fs::PermissionsExt;
            let mut perms = std::fs::metadata(&installer_path)
                .map_err(|e| format!("Falha ao ler permissões do AppImage: {e}"))?
                .permissions();
            perms.set_mode(0o755);
            std::fs::set_permissions(&installer_path, perms)
                .map_err(|e| format!("Falha ao tornar AppImage executável: {e}"))?;
            std::process::Command::new(&installer_path)
                .spawn()
                .map_err(|e| format!("Falha ao iniciar AppImage: {e}"))?;
        } else if ext == ".deb" {
            std::process::Command::new("xdg-open")
                .arg(&installer_path)
                .spawn()
                .map_err(|e| format!("Falha ao abrir pacote .deb: {e}"))?;
        } else {
            return Err("Formato de instalador não suportado automaticamente no Linux.".to_string());
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = installer_path;
        return Err("Instalação automática disponível apenas no Windows e Linux.".to_string());
    }

    app.exit(0);
    Ok(())
}

fn resolve_db_path(app: &tauri::App) -> PathBuf {
    #[cfg(all(debug_assertions, not(target_os = "android")))]
    {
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
        .app_data_dir()
        .or_else(|_| app.path().data_dir())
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

            let sync_db = db.clone();
            let state = Arc::new(ServerState {
                db,
                port,
                started_at: Utc::now(),
                engine: "tauri-axum-rusqlite",
            });

            let router = build_router(state);

            tauri::async_runtime::spawn(async move {
                turso_sync::spawn_background_sync(sync_db);
                let listener = tokio::net::TcpListener::from_std(std_listener)
                    .expect("Falha ao converter TcpListener para Tokio");
                println!("[Prometheus] Servidor local ativo em http://127.0.0.1:{port}");
                if let Err(err) = axum::serve(listener, router).await {
                    eprintln!("[Prometheus] Erro no servidor local: {err}");
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_server_info,
            open_external_url,
            install_update
        ])
        .run(tauri::generate_context!())
        .expect("Erro ao executar aplicativo Tauri Prometheus");
}
