# Changelog

Todas as alterações notáveis deste projeto serão documentadas neste arquivo.

## [Unreleased]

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
