# Prometheus — Plataforma Modular Desktop

Plataforma desktop modular construída com **Tauri**, **servidor HTTP local embutido** e **SQLite**, projetada para acoplação dinâmica de plugins (**Central de Testes**, **Gerenciador de Projetos**, **Utilitários Dev**, **Explorador SQLite** e novos módulos).

## Arquitetura

- **Desktop Shell (Tauri):** `src-tauri/`
- **Servidor HTTP Local Embutido (Axum/Rust):** sobe automaticamente em `http://127.0.0.1:47821` (com fallback para porta livre) ao iniciar o app e informa a URL exata ao frontend via comando IPC `get_server_info`.
- **Banco de Dados SQLite Local (`rusqlite` bundled):** inicializado automaticamente em `data/prometheus.db` (desenvolvimento) ou `%APPDATA%\prometheus\prometheus.db` (produção), em modo `WAL`, com tabelas do hub (`plugins`, `plugin_kv`, `app_settings`), da **Central de Testes** (`test_projects`, `test_modules`, `test_module_endpoints`, `api_credentials`, `test_environments`, `test_runs`) e do **Gerenciador de Projetos** (`tasks`, `checklist_templates`, `checklist_template_items`, `task_checklist_items`).
- **Aparência Customizável:** 4 temas globais (*Prometheus Fire*, *Clean Light*, *Midnight Ocean* e *Emerald Carbon*), formato de bordas, estilo de superfície, densidade e escala de fonte aplicados automaticamente no Hub e em todos os plugins.
- **Verificador de Atualizações via GitHub:** exibe a versão instalada no cabeçalho e consulta automaticamente as releases/tags públicas do repositório `QueirozRepos/prometheus`.
- **Frontend Modular (React + TypeScript + Vite + Tailwind CSS):** `src/`
- **Servidor Dev Espelho (Node 22 `node:sqlite`):** `dev-server/server.mjs` — implementa o mesmo contrato REST e o mesmo arquivo SQLite para desenvolvimento rápido em navegador (`npm run dev:web`) mesmo sem compilar Rust.

## Como executar (1 clique / portátil)

Basta dar **duplo clique** em `Prometheus.exe` em qualquer PC Windows:

1. **Abrir Prometheus Agora (Servidor Local + SQLite):**
   - Sobe o servidor local com SQLite (`127.0.0.1:47821`) servindo o build `dist/` e abre o aplicativo imediatamente, mantendo-se ativo na bandeja do sistema.
2. **Instalar Dependências e Abrir Instalador Tauri:**
   - Se o instalador Tauri já estiver gerado em `dist-installer/`, abre imediatamente.
   - Caso contrário, verifica e instala automaticamente o que faltar (**WebView2**, **Node.js LTS**, **Visual Studio C++ Build Tools** e **Rust/rustup**), compila o instalador nativo (`*-setup.exe` e `*.msi`), copia para `dist-installer/` e abre o instalador.
   - **Para distribuir a outras pessoas:** basta publicar o instalador de `dist-installer/` na aba **Releases** do GitHub — quem receber **não precisa instalar Rust, Node ou qualquer dependência extra**.

## Como executar via terminal (desenvolvimento)

```bash
npm install
```

### Modo Desktop Tauri (requer Rust + Visual Studio C++ Build Tools no Windows)
```bash
npm run tauri dev
```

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
