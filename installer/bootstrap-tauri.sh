#!/usr/bin/env bash
# ==============================================================================
# Bootstrap portátil do Prometheus para Linux / Ubuntu (Tauri + Servidor Local + SQLite)
# Verifica e instala automaticamente dependências ausentes (pacotes APT do Tauri,
# Node.js, Rust/rustup), compila o instalador nativo (.deb / .AppImage) e o abre.
# ==============================================================================
set -euo pipefail

FORCE_REBUILD=0
SKIP_LAUNCH_INSTALLER=0
NO_PAUSE=0

for arg in "$@"; do
  case "$arg" in
    --force-rebuild) FORCE_REBUILD=1 ;;
    --skip-launch-installer) SKIP_LAUNCH_INSTALLER=1 ;;
    --no-pause) NO_PAUSE=1 ;;
    -h|--help)
      echo "Uso: $0 [--force-rebuild] [--skip-launch-installer] [--no-pause]"
      exit 0
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
DIST_INSTALLER_DIR="$PROJECT_DIR/dist-installer"
DEB_BUNDLE_DIR="$PROJECT_DIR/src-tauri/target/release/bundle/deb"
APPIMAGE_BUNDLE_DIR="$PROJECT_DIR/src-tauri/target/release/bundle/appimage"
RELEASE_BIN="$PROJECT_DIR/src-tauri/target/release/prometheus"

step() { echo -e "\n\033[36m==> $1\033[0m"; }
ok()   { echo -e "    \033[32m[OK]\033[0m $1"; }
warn() { echo -e "    \033[33m[AVISO]\033[0m $1"; }
err()  { echo -e "\n\033[31m[ERRO]\033[0m $1" >&2; }

pause_on_error() {
  if [[ "$NO_PAUSE" -eq 0 && -t 0 ]]; then
    echo ""
    read -r -p "Pressione ENTER para fechar..."
  fi
}

trap 'pause_on_error' ERR

refresh_env() {
  if [[ -f "$HOME/.cargo/env" ]]; then
    # shellcheck disable=SC1091
    source "$HOME/.cargo/env"
  fi
  export PATH="$HOME/.cargo/bin:$PATH"
}

get_expected_version() {
  node -e '
    const fs = require("fs");
    const path = require("path");
    const dir = process.argv[1];
    for (const rel of ["src-tauri/tauri.conf.json", "package.json"]) {
      const p = path.join(dir, rel);
      if (fs.existsSync(p)) {
        try {
          const j = JSON.parse(fs.readFileSync(p, "utf8"));
          if (j.version) { console.log(j.version); process.exit(0); }
        } catch {}
      }
    }
  ' "$PROJECT_DIR" 2>/dev/null || true
}

get_latest_source_mtime() {
  local latest=0
  local files=(
    "$PROJECT_DIR/package.json"
    "$PROJECT_DIR/index.html"
    "$PROJECT_DIR/src-tauri/tauri.conf.json"
    "$PROJECT_DIR/src-tauri/Cargo.toml"
  )
  for f in "${files[@]}"; do
    if [[ -f "$f" ]]; then
      local t
      t=$(stat -c %Y "$f" 2>/dev/null || echo 0)
      (( t > latest )) && latest=$t
    fi
  done
  for d in "$PROJECT_DIR/src" "$PROJECT_DIR/src-tauri/src"; do
    if [[ -d "$d" ]]; then
      local t
      t=$(find "$d" -type f -printf '%T@\n' 2>/dev/null | sort -nr | head -n1 | cut -d. -f1 || echo 0)
      t=${t:-0}
      (( t > latest )) && latest=$t
    fi
  done
  echo "$latest"
}

find_existing_installer() {
  local expected_ver latest_src
  expected_ver="$(get_expected_version)"
  latest_src="$(get_latest_source_mtime)"

  local deb_pattern="*.deb"
  local appimage_pattern="*.AppImage"
  if [[ -n "$expected_ver" ]]; then
    deb_pattern="*_${expected_ver}_*.deb"
    appimage_pattern="*_${expected_ver}_*.AppImage"
  fi

  for dir in "$DIST_INSTALLER_DIR" "$DEB_BUNDLE_DIR" "$APPIMAGE_BUNDLE_DIR"; do
    [[ -d "$dir" ]] || continue
    for pat in "$deb_pattern" "$appimage_pattern"; do
      local candidate
      candidate=$(find "$dir" -maxdepth 1 -type f -name "$pat" -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -n1 | cut -d' ' -f2- || true)
      if [[ -n "$candidate" && -f "$candidate" ]]; then
        local mtime
        mtime=$(stat -c %Y "$candidate" 2>/dev/null || echo 0)
        if (( mtime >= latest_src )); then
          echo "$candidate"
          return 0
        fi
      fi
    done
  done
  return 1
}

launch_installer() {
  local file="$1"
  if [[ "$SKIP_LAUNCH_INSTALLER" -eq 1 ]]; then
    return 0
  fi
  step "Abrindo instalador do Tauri..."
  if [[ "$file" == *.deb ]]; then
    if command -v xdg-open >/dev/null 2>&1 && [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
      xdg-open "$file" >/dev/null 2>&1 &
      ok "Instalador aberto via interface gráfica. Para instalar via terminal: sudo apt install \"$file\""
    else
      echo "    Para instalar via terminal execute:"
      echo "    sudo apt install \"$file\""
    fi
  elif [[ "$file" == *.AppImage ]]; then
    chmod +x "$file"
    if [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
      "$file" >/dev/null 2>&1 &
    fi
  fi
}

echo -e "\033[34m============================================================\033[0m"
echo -e "\033[97m  PROMETHEUS - Preparador & Instalador Tauri (Linux/Ubuntu)\033[0m"
echo -e "\033[34m============================================================\033[0m"
echo "Diretório do projeto: $PROJECT_DIR"

refresh_env

if [[ "$FORCE_REBUILD" -eq 0 ]] && command -v node >/dev/null 2>&1; then
  if existing=$(find_existing_installer); then
    step "Instalador Tauri já encontrado!"
    ok "$existing"
    launch_installer "$existing"
    exit 0
  fi
fi

# 1. Dependências de sistema Ubuntu/Debian para Tauri v2
step "1/5 Verificando dependências nativas do Tauri (WebKitGTK, GTK3, build-essential)..."
REQUIRED_PKGS=(
  build-essential
  curl
  wget
  file
  pkg-config
  libwebkit2gtk-4.1-dev
  libxdo-dev
  libssl-dev
  libayatana-appindicator3-dev
  librsvg2-dev
)

MISSING_PKGS=()
if command -v dpkg >/dev/null 2>&1; then
  for pkg in "${REQUIRED_PKGS[@]}"; do
    if ! dpkg -s "$pkg" >/dev/null 2>&1; then
      MISSING_PKGS+=("$pkg")
    fi
  done
fi

if [[ ${#MISSING_PKGS[@]} -eq 0 ]]; then
  ok "Dependências nativas do sistema já instaladas."
else
  warn "Pacotes ausentes: ${MISSING_PKGS[*]}"
  if command -v apt-get >/dev/null 2>&1; then
    echo "    Instalando via apt (pode solicitar senha sudo)..."
    sudo apt-get update || warn "apt-get update falhou em algum repositório de terceiros; continuando com a instalação..."
    sudo apt-get install -y "${MISSING_PKGS[@]}"
    ok "Dependências nativas instaladas."
  else
    err "apt-get não disponível. Instale manualmente os pacotes equivalentes para sua distribuição."
    exit 1
  fi
fi

# 2. Node.js
step "2/5 Verificando Node.js..."
if command -v node >/dev/null 2>&1; then
  ok "Node.js encontrado ($(node -v))."
else
  warn "Node.js não encontrado. Instalando Node.js LTS via NodeSource..."
  curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
  sudo apt-get install -y nodejs
  ok "Node.js instalado ($(node -v))."
fi

# 3. Rust / Cargo
step "3/5 Verificando Rust (rustup / cargo)..."
refresh_env
if command -v cargo >/dev/null 2>&1; then
  ok "Rust encontrado ($(cargo -V))."
else
  warn "Rust não encontrado. Instalando rustup automaticamente..."
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable --profile minimal
  refresh_env
  ok "Rust instalado ($(cargo -V))."
fi

# 4. Dependências NPM
step "4/5 Verificando dependências NPM em $PROJECT_DIR..."
cd "$PROJECT_DIR"
if [[ ! -d "$PROJECT_DIR/node_modules" ]]; then
  echo "    Executando npm install..."
  npm install
else
  ok "node_modules já presente."
fi

# 5. Compilar instalador nativo Tauri (.deb e .AppImage)
step "5/5 Compilando instalador nativo Tauri (.deb) — a primeira compilação leva alguns minutos..."
npx tauri build --bundles deb

# Organizar instaladores em dist-installer/
step "Organizando instaladores em dist-installer/..."
mkdir -p "$DIST_INSTALLER_DIR"
find "$DIST_INSTALLER_DIR" -maxdepth 1 -type f \( -name "*.deb" -o -name "*.AppImage" -o -name "Prometheus-Portable" \) -delete 2>/dev/null || true

EXPECTED_VER="$(get_expected_version)"
DEB_GLOB="*.deb"
APPIMAGE_GLOB="*.AppImage"
if [[ -n "$EXPECTED_VER" ]]; then
  DEB_GLOB="*_${EXPECTED_VER}_*.deb"
  APPIMAGE_GLOB="*_${EXPECTED_VER}_*.AppImage"
fi

if [[ -d "$DEB_BUNDLE_DIR" ]]; then
  while IFS= read -r -d '' f; do
    cp -f "$f" "$DIST_INSTALLER_DIR/"
    ok "Copiado: $(basename "$f")"
  done < <(find "$DEB_BUNDLE_DIR" -maxdepth 1 -type f -name "$DEB_GLOB" -print0)
fi

if [[ -d "$APPIMAGE_BUNDLE_DIR" ]]; then
  while IFS= read -r -d '' f; do
    cp -f "$f" "$DIST_INSTALLER_DIR/"
    chmod +x "$DIST_INSTALLER_DIR/$(basename "$f")"
    ok "Copiado: $(basename "$f")"
  done < <(find "$APPIMAGE_BUNDLE_DIR" -maxdepth 1 -type f -name "$APPIMAGE_GLOB" -print0)
fi

if [[ -f "$RELEASE_BIN" ]]; then
  cp -f "$RELEASE_BIN" "$DIST_INSTALLER_DIR/Prometheus-Portable"
  chmod +x "$DIST_INSTALLER_DIR/Prometheus-Portable"
  ok "Copiado executável autônomo: Prometheus-Portable"
fi

FINAL_INSTALLER=$(find_existing_installer || true)
if [[ -z "$FINAL_INSTALLER" ]]; then
  err "Build finalizado, mas nenhum instalador .deb/.AppImage foi encontrado."
  exit 1
fi

echo ""
echo -e "\033[32m============================================================\033[0m"
echo -e "\033[32m  PRONTO! Instalador Tauri para Ubuntu gerado em:\033[0m"
echo -e "\033[97m  $FINAL_INSTALLER\033[0m"
echo -e "\033[37m  Para instalar via terminal: sudo apt install \"$FINAL_INSTALLER\"\033[0m"
echo -e "\033[32m============================================================\033[0m"

launch_installer "$FINAL_INSTALLER"
