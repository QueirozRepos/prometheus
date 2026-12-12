#!/usr/bin/env bash
# ==============================================================================
# Inicializador portátil do Prometheus para Linux / Ubuntu
# Equivalente ao Prometheus.exe (Windows)
# ==============================================================================
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_DIR="$PROJECT_DIR/dist"
SERVER_SCRIPT="$PROJECT_DIR/dev-server/server.mjs"
BOOTSTRAP_SCRIPT="$PROJECT_DIR/installer/bootstrap-tauri.sh"
URL="http://127.0.0.1:47821"

open_browser() {
  if command -v xdg-open >/dev/null 2>&1 && [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
    xdg-open "$URL" >/dev/null 2>&1 &
  fi
}

start_portable_web() {
  cd "$PROJECT_DIR"
  if ! command -v node >/dev/null 2>&1; then
    echo "[ERRO] Node.js 22+ não encontrado. Execute primeiro a opção 2 (Instalar Dependências) ou instale o Node.js LTS."
    exit 1
  fi

  if [[ ! -d "$PROJECT_DIR/node_modules" ]]; then
    echo "==> Instalando dependências NPM (npm install)..."
    npm install
  fi

  if [[ ! -f "$DIST_DIR/index.html" ]]; then
    echo "==> Compilando interface frontend (npm run build)..."
    npm run build
  fi

  echo "==> Iniciando servidor local Prometheus + SQLite em $URL ..."
  node "$SERVER_SCRIPT" &
  local server_pid=$!

  cleanup() {
    if kill -0 "$server_pid" >/dev/null 2>&1; then
      kill "$server_pid" >/dev/null 2>&1 || true
    fi
  }
  trap cleanup EXIT INT TERM

  # Aguardar porta 47821 subir
  for _ in $(seq 1 30); do
    if curl -fsS "$URL/api/health" >/dev/null 2>&1 || curl -fsS "$URL" >/dev/null 2>&1; then
      break
    fi
    sleep 0.3
  done

  echo "==> Prometheus ativo em $URL (pressione Ctrl+C para encerrar)"
  open_browser
  wait "$server_pid"
}

run_installer_bootstrap() {
  bash "$BOOTSTRAP_SCRIPT" "$@"
}

case "${1:-}" in
  --web)
    start_portable_web
    exit 0
    ;;
  --installer)
    shift
    run_installer_bootstrap "$@"
    exit 0
    ;;
esac

if [[ ! -t 0 ]] && command -v zenity >/dev/null 2>&1; then
  choice=$(zenity --list --radiolist \
    --title="Prometheus — Hub Modular" \
    --text="Escolha como deseja iniciar o Prometheus:" \
    --width=520 --height=240 \
    --column="" --column="Opção" --column="Descrição" \
    TRUE  "1" "Abrir Prometheus Agora (Servidor Local + SQLite)" \
    FALSE "2" "Instalar Dependências e Gerar/Abrir Instalador Tauri (.deb)" || true)
else
  echo "============================================================"
  echo "  PROMETHEUS — Hub Modular (Linux / Ubuntu)"
  echo "============================================================"
  echo "  1) Abrir Prometheus Agora (Servidor Local + SQLite)"
  echo "  2) Instalar Dependências e Gerar/Abrir Instalador Tauri (.deb)"
  echo "  0) Sair"
  echo ""
  read -r -p "Escolha uma opção [1]: " choice
  choice="${choice:-1}"
fi

case "$choice" in
  1) start_portable_web ;;
  2) run_installer_bootstrap ;;
  0|"") exit 0 ;;
  *)
    echo "Opção inválida: $choice"
    exit 1
    ;;
esac
