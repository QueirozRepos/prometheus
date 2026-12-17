# Changelog

Todas as alterações notáveis deste projeto serão documentadas neste arquivo.

## [Unreleased]

## [1.6.3] - 2026-12-17

### Changed
- Melhorada a visualização mobile no **Gerenciador de Projetos** (`src/plugins/gerenciador-projetos/components/TaskCard.tsx`): no celular, o título do projeto/tarefa agora ocupa toda a largura em destaque com quebra de linha, e os botões de ação são posicionados logo abaixo do título.

## [1.6.2] - 2026-12-16

### Fixed
- Corrigida a migração inicial de schema em bancos vazios (`src-tauri/src/auth.rs` e `dev-server/auth.mjs`) para garantir a criação da coluna `user_id` em `test_projects`, `api_credentials`, `test_environments`, `test_modules`, `test_runs`, `tasks` e `checklist_templates` mesmo quando o banco inicia com 0 usuários, corrigindo o erro `table test_projects has no column named user_id` ao conectar ao Turso pela tela de login.

## [1.6.1] - 2026-12-16

### Changed
- Melhorias abrangentes de UI/UX para dispositivos móveis (`viewport-fit=cover`, suporte a `safe-area-inset`, `100dvh`, bloqueio de overflow horizontal, modais adaptáveis ao viewport, cabeçalho compacto em `Header.tsx`, grid de métricas/filtros responsivos em `Dashboard.tsx`, cabeçalho compacto em `PluginWorkspace.tsx` e sidebar empilhável em `diagram-studio`).
- Removido o usuário padrão (`SEED_USER`) na inicialização do banco SQLite (`src-tauri/src/auth.rs` e `dev-server/auth.mjs`), garantindo que qualquer nova instalação comece com 0 usuários.

### Fixed
- Corrigido erro `401 Unauthorized` ao executar testes na **Central de Testes** (`src/plugins/central-testes/runner.ts`), garantindo o envio do cabeçalho de autenticação da sessão Prometheus (`getAuthHeaders()`) nas requisições ao proxy local `/api/tests/proxy`.
- Corrigido erro `Cannot read properties of undefined (reading 'username')` na autenticação (`src/core/api.ts`, `src/App.tsx` e `src/components/Header.tsx`) com validação de payload e acesso seguro.
- Garantida a cópia explícita dos ícones `src-tauri/icons/android/*` para `src-tauri/gen/android/app/src/main/res/` após `npx tauri android init --ci` em `.github/workflows/release.yml` e `installer/bootstrap-android.sh`, corrigindo o ícone do `.apk` no Android.

## [1.6.0] - 2026-12-16

### Added
- Reordenação de abas de plugins abertos por arraste em `PluginTabBar.tsx`.
- Suporte a destacar abas de plugins para novas janelas nativas no desktop (`WebviewWindow`) arrastando a aba para fora do app ou pelo botão na aba, com botão **"Fixar de volta"** e reacoplamento automático ao arrastar a janela sobre a barra superior do Prometheus (`src/core/window-tabs.ts`, `src/App.tsx`, `src-tauri/capabilities/default.json`).
- Botão de engrenagem na tela de login (`AuthScreen.tsx`) para **conectar ao Turso** ou **importar arquivo `.db`** antes de autenticar, funcionando no Desktop e no Android.
- Backup automático de segurança do banco `.db` anterior (na pasta `backups/` com `PRAGMA wal_checkpoint(TRUNCATE)`) antes de importar um `.db` ou conectar ao Turso, com listagem, notificação pós-login e restauração em `ServerStatusModal.tsx`.
- Documentação das novas funcionalidades e builds multiplataforma atualizada no `README.md`.

### Fixed
- Gerados os ícones multiplataforma e Android (`src-tauri/icons/android/mipmap-*`) a partir de `public/icon.svg` para que o `.apk` utilize o ícone de fogo do Prometheus.
- Configurado `network_security_config.xml` e `android:usesCleartextTraffic="true"` no build Android (`.github/workflows/release.yml` e `installer/bootstrap-android.sh`), além de retentativas automáticas de conexão inicial em `src/App.tsx`, corrigindo o erro de servidor local offline (`127.0.0.1:47821`) no WebView Android.

## [1.5.1] - 2026-12-12

### Fixed
- Corrigido o job `publish-android-apk` em `.github/workflows/release.yml` para usar diretamente o Android SDK pré-instalado no runner Ubuntu (`/usr/local/lib/android/sdk`) em vez da action `android-actions/setup-android@v3` que falhou na versão `v1.5.0`.

## [1.5.0] - 2026-12-12

### Added
- Suporte e builder para Android (`.apk` ARM64):
  - Script local `installer/bootstrap-android.sh` e novos scripts `bootstrap:tauri:android` e `build:apk` no `package.json` para inicializar `src-tauri/gen/android`, compilar e assinar o `.apk` em `dist-installer/`.
  - Job `publish-android-apk` adicionado ao workflow `.github/workflows/release.yml` para compilar, assinar e anexar o pacote `.apk` automaticamente às Releases do GitHub (e como artifact do Actions).
  - Ajustes de compatibilidade Android em `src-tauri/src/lib.rs` (`resolve_db_path` com `app_data_dir()` e `open_external_url` via `am start`) e detecção de `.apk` no verificador de atualizações (`src/core/version.ts`).

## [1.4.0] - 2026-12-12

### Added
- Suporte completo de empacotamento e execução para Linux/Ubuntu:
  - Script inicializador portátil `Prometheus.sh` (equivalente ao `Prometheus.exe` no Windows) com modos `--web` (servidor local + SQLite) e `--installer`.
  - Script de bootstrap e build `installer/bootstrap-tauri.sh` (equivalente ao `installer/bootstrap-tauri.ps1`) para verificar/instalar dependências APT do Tauri, Node.js, Rust/rustup, compilar o pacote `.deb` e organizar os artefatos em `dist-installer/`.
  - Novos scripts `bootstrap:tauri:linux`, `build:deb` e `build:linux` no `package.json`, além de tornar `sync:webawesome` multiplataforma via Node.js.
  - Configuração `bundle.linux` (`deb` e `appimage`) em `src-tauri/tauri.conf.json`.
  - Suporte a atualização automática via `.deb` e `.AppImage` em `src/core/version.ts` e `src-tauri/src/lib.rs` (`install_update`).
  - Workflow `.github/workflows/release.yml` atualizado com matriz `windows-latest` (`nsis,msi`) e `ubuntu-22.04` (`deb,appimage`) para publicar pacotes de Windows e Linux nas Releases do GitHub.
  - Documentação de uso, dependências e build no Linux/Ubuntu adicionada ao `README.md`.
- Sincronização com Turso (libSQL) para o banco SQLite (`src-tauri/src/turso_sync.rs`, `dev-server/turso-sync.mjs`, `src-tauri/src/server.rs`, `dev-server/server.mjs`, `src/core/api.ts`, `src/components/SettingsModal.tsx`):
  - Configuração de URL/token do Turso na interface de Configurações, teste de conexão, fila de alterações offline e sincronização bidirecional entre SQLite local e Turso.

## [1.3.0] - 2026-12-11

### Added
- Novo painel **Gerador de cURL** no plugin **Utilitários Dev** (`src/plugins/utilitarios-dev/components/CurlPanel.tsx`) para montar, importar e copiar comandos `cURL` com suporte a métodos HTTP, Query Params, Headers, autenticação (Bearer, Basic, API Key), body (`JSON`, `Raw`, `x-www-form-urlencoded`, `multipart/form-data`), flags cURL e exportação formatada para Bash, CMD e PowerShell.

## [1.2.0] - 2026-12-11

### Added
- Novo painel **Contador de Combinações & Entropia** no plugin **Utilitários Dev** (`src/plugins/utilitarios-dev/components/CombinationsPanel.tsx`) para calcular o total exato de combinações ($N^L$ com `BigInt`), bits de entropia, anagramas distintos de uma palavra de referência e tempo médio de força bruta, com suporte a `a-z`, `A-Z`, `0-9`, símbolos e caracteres extras (padrão de 14 caracteres alfanuméricos).
- Novo plugin **Estúdio de Diagramas** (`src/plugins/diagram-studio/`) baseado em ReactFlow (`@xyflow/react`), Dagre (`@dagrejs/dagre`) e `html-to-image` para criação de mapas mentais, modelagem de banco de dados (ERD com colunas PK/FK e geração de SQL DDL), arquiteturas de sistema (incluindo elementos Usuário/Ator, Camada MVC, Banco de Dados cilíndrico e setas bidirecionais) e notas, com barra de elementos separada por tipo de diagrama, persistência no SQLite local, importação de tabelas do SQLite, auto-layout e exportação PNG/JSON/SQL.

### Fixed
- Corrigida a atualização dos campos `<wa-select>` e `<wa-switch>` no inspetor de propriedades do **Estúdio de Diagramas** (`src/plugins/diagram-studio/components/InspectorDrawer.tsx`) utilizando `onChange` compatível com Web Awesome e React 19.
- Adicionado cabeçalho `Cache-Control: no-store, no-cache, must-revalidate` para arquivos `.html` em `dev-server/server.mjs`, evitando que o navegador exiba versões antigas em cache ao abrir o servidor portátil via `Prometheus.exe`.

## [1.1.2] - 2026-12-08

### Added
- Workflow do GitHub Actions (`.github/workflows/release.yml`) para compilar e anexar automaticamente os instaladores Windows (`.exe` NSIS e `.msi`) às Releases no GitHub sempre que uma tag `v*` for publicada.

## [1.1.1] - 2026-12-08

### Added
- Botão **Atualizar** na seção de Versão & Atualizações (`src/components/SettingsModal.tsx`, `src/core/version.ts`, `src-tauri/src/lib.rs`) para baixar e executar automaticamente o instalador da nova release no Tauri (ou abrir a página da release quando não houver executável anexado).

### Fixed
- Corrigida a abertura de links externos (**Ver Release** e link do repositório GitHub) no aplicativo desktop Tauri através do comando `open_external_url` em `src-tauri/src/lib.rs`.

## [1.1.0] - 2026-12-08

### Added
- Suporte a abertura simultânea de múltiplos plugins em abas (`src/components/PluginTabBar.tsx`, `src/App.tsx`, `src/components/PluginWorkspace.tsx`, `src/components/PluginCard.tsx`, `src/pages/Dashboard.tsx`), preservando o estado de cada plugin aberto ao alternar entre abas ou retornar ao Dashboard.

## [1.0.2] - 2026-12-08

### Added
- Criada skill `.agents/skills/prometheus-release/SKILL.md` para fluxo de versionamento, commits e releases.
- Criada regra `AGENTS.md` para registro automático de alterações no `CHANGELOG.md`.

### Fixed
- Corrigido erro HTTP 404 ao entrar ou criar conta no aplicativo desktop Tauri (`src-tauri`): implementadas as rotas `/api/auth/register`, `/api/auth/login`, `/api/auth/me` e `/api/auth/logout` com PBKDF2-SHA256, migração automática/idempotente de schema (`users`, `sessions`, `user_plugin_prefs`, `user_settings`) e isolamento por `user_id` em `db.rs`, `server.rs`, `tests_api.rs` e `manager_api.rs`.
- Corrigida detecção de instalador em `installer/Launcher.cs` e `installer/bootstrap-tauri.ps1` para validar a versão esperada (`tauri.conf.json`/`package.json`) e a data de modificação do código-fonte antes de reutilizar instaladores, além de limpar versões antigas em `dist-installer/` ao recompilar.

### Removed
- Removida pasta residual `v2/data` após encerramento do processo `dev-server/server.mjs`.

## [1.0.1] - 2026-12-07

### Fixed
- Corrigido erro `spawn EINVAL` ao iniciar o Vite no Windows em modo desenvolvimento.

## [1.0.0] - 2026-12-07

### Added
- Release inicial da plataforma modular Prometheus (Tauri + servidor HTTP local + SQLite).
