# Prometheus — Plataforma Modular Desktop

Plataforma desktop modular construída com **Tauri**, **servidor HTTP local embutido** e **SQLite**, projetada para acoplação dinâmica de plugins (**Central de Testes**, **Gerenciador de Projetos**, **Utilitários Dev**, **Explorador SQLite** e novos módulos).

## Arquitetura

- **Desktop Shell (Tauri):** `src-tauri/` (Windows, Linux e Android `.apk`)
- **Abas Reordenáveis e Janelas Destacadas (Desktop):** arraste as abas de plugins para reordená-las ou arraste uma aba para fora do aplicativo para abri-la em uma nova janela nativa; para retornar, clique em **Fixar de volta** ou arraste a janela sobre a barra superior do Prometheus.
- **Servidor HTTP Local Embutido (Axum/Rust):** sobe automaticamente em `http://127.0.0.1:47821` (com fallback para porta livre) ao iniciar o app e informa a URL exata ao frontend via comando IPC `get_server_info`.
- **Banco de Dados SQLite Local (`rusqlite` bundled) + Turso:** inicializado automaticamente em `data/prometheus.db` (desenvolvimento), `%APPDATA%\prometheus\prometheus.db` (Windows), `~/.local/share/app.prometheus/prometheus.db` (Linux) ou `app_data_dir` (Android), em modo `WAL`, com sincronização opcional via **Turso (libSQL)**.
- **Importação de `.db`, Turso na Tela de Login e Backups Automáticos:** na tela de login, o botão de engrenagem permite conectar ao Turso ou importar um arquivo `.db` antes de autenticar. Sempre que o banco é substituído ou conectado ao Turso, um backup automático é salvo na pasta `backups/` e pode ser visualizado ou restaurado pelo usuário logado em **Status do Servidor**.
- **Aparência Customizável:** 4 temas globais (*Prometheus Fire*, *Clean Light*, *Midnight Ocean* e *Emerald Carbon*), formato de bordas, estilo de superfície, densidade e escala de fonte aplicados automaticamente no Hub e em todos os plugins.
- **Verificador de Atualizações via GitHub:** exibe a versão instalada no cabeçalho e consulta automaticamente as releases/tags públicas do repositório `QueirozRepos/prometheus`.
- **Frontend Modular (React + TypeScript + Vite + Tailwind CSS):** `src/`
- **Servidor Dev Espelho (Node 22 `node:sqlite`):** `dev-server/server.mjs` — implementa o mesmo contrato REST e o mesmo arquivo SQLite para desenvolvimento rápido em navegador (`npm run dev:web`) mesmo sem compilar Rust.

## Como executar (1 clique / portátil)

### Windows
Basta dar **duplo clique** em `Prometheus.exe` em qualquer PC Windows:

1. **Abrir Prometheus Agora (Servidor Local + SQLite):**
   - Sobe o servidor local com SQLite (`127.0.0.1:47821`) servindo o build `dist/` e abre o aplicativo imediatamente, mantendo-se ativo na bandeja do sistema.
2. **Instalar Dependências e Abrir Instalador Tauri:**
   - Se o instalador Tauri já estiver gerado em `dist-installer/`, abre imediatamente.
   - Caso contrário, verifica e instala automaticamente o que faltar (**WebView2**, **Node.js LTS**, **Visual Studio C++ Build Tools** e **Rust/rustup**), compila o instalador nativo (`*-setup.exe` e `*.msi`), copia para `dist-installer/` e abre o instalador.
   - **Para distribuir a outras pessoas:** basta publicar o instalador de `dist-installer/` na aba **Releases** do GitHub — quem receber **não precisa instalar Rust, Node ou qualquer dependência extra**.

### Linux / Ubuntu
Execute `./Prometheus.sh` no terminal (ou clique para abrir com menu gráfico via Zenity):

1. **Abrir Prometheus Agora (Servidor Local + SQLite):** `./Prometheus.sh --web`
   - Compila `dist/` se necessário, sobe o servidor local (`127.0.0.1:47821`) com SQLite e abre no navegador.
2. **Instalar Dependências e Gerar/Abrir Instalador Tauri (`.deb`):** `./Prometheus.sh --installer` (ou `npm run bootstrap:tauri:linux`)
   - Verifica e instala automaticamente os pacotes nativos do Tauri via `apt` (`libwebkit2gtk-4.1-dev`, `build-essential`, `libxdo-dev`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`), **Node.js LTS** e **Rust/rustup**, compila o pacote `.deb` (e copia para `dist-installer/`).

## Como executar via terminal (desenvolvimento)

```bash
npm install
```

### Modo Desktop Tauri
- **Windows:** requer Rust + Visual Studio C++ Build Tools (`npm run tauri dev`)
- **Ubuntu/Debian:** requer Rust + dependências nativas do WebKitGTK (`npm run tauri dev`)
  - Para gerar apenas o instalador Ubuntu `.deb`: `npm run build:deb` (ou `npm run build:linux` para `.deb` + `.AppImage`)

### Android (`.apk`)
- Requer JDK 17, Android SDK/NDK e target `aarch64-linux-android` no Rust (`npm run bootstrap:tauri:android` no Linux/macOS ou via GitHub Actions).
- Os builds automáticos para **Windows (`.exe`/`.msi`)**, **Linux (`.deb`/`.AppImage`)** e **Android (`.apk`)** também são gerados e publicados automaticamente pelo workflow `.github/workflows/release.yml` ao enviar uma tag `v*`.

### Modo Navegador com Servidor Local + SQLite (Node 22+)
```bash
npm run dev:web
```
Acesse `http://localhost:1420` (API local rodando em `http://127.0.0.1:47821`).

## Versionamento & Releases no GitHub

O projeto usa **Versionamento Semântico** (`MAJOR.MINOR.PATCH`), sincronizado automaticamente entre `package.json`, `src-tauri/tauri.conf.json` e `src-tauri/Cargo.toml`:

```bash
# Correção de bug (ex.: 1.0.0 -> 1.0.1)
npm run release -- patch --commit

# Nova funcionalidade (ex.: 1.0.1 -> 1.1.0)
npm run release -- minor --commit

# Mudança grande (ex.: 1.1.0 -> 2.0.0)
npm run release -- major --commit

# Enviar código + tag para o GitHub
git push origin main --tags
```

Depois de enviar a tag, basta criar uma **Release** no GitHub para aquela tag (anexando opcionalmente o instalador `.exe`/`.msi`) — o Prometheus instalado nos computadores detectará a atualização automaticamente.

## Como acoplar um novo plugin

### Opção 1 — Módulo React Drop-in (descoberta automática)
Crie o arquivo `src/plugins/<id-do-plugin>/index.tsx` exportando um `PluginModule`:

```tsx
import type { PluginContext, PluginModule } from "../../core/types";

function MinhaFerramenta({ ctx }: { ctx: PluginContext }) {
  // Persistência pronta no SQLite local:
  // await ctx.storage.set("dados", { ok: true });
  return <div>Conteúdo da ferramenta</div>;
}

const plugin: PluginModule = {
  manifest: {
    id: "minha-ferramenta",
    name: "Minha Ferramenta",
    description: "Descrição exibida no card do Dashboard.",
    version: "1.0.0",
    category: "Operações",
    icon: "wrench",
    accent: "blue",
  },
  Component: MinhaFerramenta,
};

export default plugin;
```

Ao salvar o arquivo, o Vite descobre automaticamente o plugin, sincroniza no SQLite local e exibe o card no Dashboard.

### Opção 2 — Acoplamento dinâmico via UI / API
Clique em **Acoplar Plugin** no cabeçalho do Dashboard para registrar no SQLite uma aplicação web externa/local ou um slot planejado.
