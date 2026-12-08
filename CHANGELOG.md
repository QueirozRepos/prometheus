# Changelog

Todas as alterações notáveis deste projeto serão documentadas neste arquivo.

## [Unreleased]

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
