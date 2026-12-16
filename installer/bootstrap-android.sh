#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=== Prometheus Android APK Builder ==="

# 1. Verifica Java
if ! command -v java >/dev/null 2>&1; then
  echo "Erro: Java (JDK 17+) não encontrado no PATH."
  echo "Instale com: sudo apt install -y openjdk-17-jdk"
  exit 1
fi

# 2. Detecta ANDROID_HOME
if [ -z "${ANDROID_HOME:-}" ]; then
  if [ -d "$HOME/Android/Sdk" ]; then
    export ANDROID_HOME="$HOME/Android/Sdk"
  elif [ -d "/opt/android-sdk" ]; then
    export ANDROID_HOME="/opt/android-sdk"
  else
    echo "Erro: ANDROID_HOME não definido e SDK não encontrado em ~/Android/Sdk."
    echo "Instale o Android SDK + NDK ou use o GitHub Actions (.github/workflows/release.yml)."
    exit 1
  fi
fi

# 3. Detecta NDK_HOME
if [ -z "${NDK_HOME:-}" ] && [ -d "$ANDROID_HOME/ndk" ]; then
  LATEST_NDK="$(ls -1 "$ANDROID_HOME/ndk" 2>/dev/null | sort -V | tail -n 1 || true)"
  if [ -n "$LATEST_NDK" ]; then
    export NDK_HOME="$ANDROID_HOME/ndk/$LATEST_NDK"
  fi
fi

if [ -z "${NDK_HOME:-}" ] || [ ! -d "$NDK_HOME" ]; then
  echo "Erro: Android NDK não encontrado em $ANDROID_HOME/ndk."
  echo "Instale o NDK via Android Studio ou sdkmanager (ex.: sdkmanager 'ndk;27.2.12479018')."
  exit 1
fi

export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"

# 4. Garante targets Rust para Android
if command -v rustup >/dev/null 2>&1; then
  rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android
fi

# 5. Instala dependências Node se necessário
if [ ! -d "$ROOT_DIR/node_modules" ]; then
  npm ci
fi

# 6. Inicializa projeto Android Tauri se ainda não existir
if [ ! -d "$ROOT_DIR/src-tauri/gen/android" ]; then
  echo "Inicializando src-tauri/gen/android..."
  npx tauri android init --ci
fi

# 6.0.1 Copia os ícones do Prometheus para os recursos Android (sobrescreve o ícone padrão do Tauri)
if [ -d "$ROOT_DIR/src-tauri/icons/android" ] && [ -d "$ROOT_DIR/src-tauri/gen/android/app/src/main/res" ]; then
  cp -rf "$ROOT_DIR/src-tauri/icons/android/"* "$ROOT_DIR/src-tauri/gen/android/app/src/main/res/"
fi

# 6.1 Garante permissão de tráfego HTTP local (127.0.0.1) no Android WebView
node -e '
  const fs = require("fs");
  const path = require("path");
  const xmlDir = "src-tauri/gen/android/app/src/main/res/xml";
  fs.mkdirSync(xmlDir, { recursive: true });
  fs.writeFileSync(path.join(xmlDir, "network_security_config.xml"), `<?xml version="1.0" encoding="utf-8"?>\n<network-security-config>\n    <domain-config cleartextTrafficPermitted="true">\n        <domain includeSubdomains="true">127.0.0.1</domain>\n        <domain includeSubdomains="true">localhost</domain>\n        <domain includeSubdomains="true">10.0.2.2</domain>\n    </domain-config>\n</network-security-config>\n`);
  const manifestPath = "src-tauri/gen/android/app/src/main/AndroidManifest.xml";
  if (fs.existsSync(manifestPath)) {
    let manifest = fs.readFileSync(manifestPath, "utf8");
    if (!manifest.includes("android:usesCleartextTraffic")) {
      manifest = manifest.replace("<application", "<application\n        android:usesCleartextTraffic=\"true\"");
    }
    if (!manifest.includes("android:networkSecurityConfig")) {
      manifest = manifest.replace("<application", "<application\n        android:networkSecurityConfig=\"@xml/network_security_config\"");
    }
    fs.writeFileSync(manifestPath, manifest);
  }
'

# 7. Compila APK (ARM64 por padrão; passe --all para universal)
TARGET_ARG="--target aarch64"
if [ "${1:-}" = "--all" ]; then
  TARGET_ARG=""
fi

echo "Compilando APK Tauri..."
# shellcheck disable=SC2086
npx tauri android build --apk $TARGET_ARG

# 8. Localiza APK gerado e assina se necessário
APK_DIR="$ROOT_DIR/src-tauri/gen/android/app/build/outputs/apk"
RAW_APK="$(find "$APK_DIR" -type f -name "*.apk" | head -n 1 || true)"
if [ -z "$RAW_APK" ]; then
  echo "Erro: nenhum arquivo .apk encontrado em $APK_DIR"
  exit 1
fi

VERSION="$(node -e "console.log(require('./package.json').version)")"
mkdir -p "$ROOT_DIR/dist-installer"
OUT_APK="$ROOT_DIR/dist-installer/Prometheus-v${VERSION}-android-arm64.apk"

if [[ "$RAW_APK" == *-unsigned.apk ]]; then
  APKSIGNER="$(find "$ANDROID_HOME/build-tools" -name apksigner 2>/dev/null | sort -V | tail -n 1 || true)"
  if [ -n "$APKSIGNER" ]; then
    KEYSTORE="$HOME/.android/prometheus-release.keystore"
    mkdir -p "$HOME/.android"
    if [ ! -f "$KEYSTORE" ]; then
      keytool -genkeypair -v \
        -keystore "$KEYSTORE" \
        -alias prometheus \
        -keyalg RSA -keysize 2048 -validity 10000 \
        -storepass prometheus -keypass prometheus \
        -dname "CN=Prometheus, OU=Dev, O=Prometheus, L=Local, ST=Local, C=BR"
    fi
    "$APKSIGNER" sign \
      --ks "$KEYSTORE" \
      --ks-key-alias prometheus \
      --ks-pass pass:prometheus \
      --key-pass pass:prometheus \
      --out "$OUT_APK" \
      "$RAW_APK"
  else
    cp "$RAW_APK" "$OUT_APK"
  fi
else
  cp "$RAW_APK" "$OUT_APK"
fi

echo "APK gerado em: $OUT_APK"
