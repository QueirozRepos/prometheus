# Changelog

Todas as alterações notáveis deste projeto serão documentadas neste arquivo.

## [Unreleased]

### Added
- Criada skill `.agents/skills/prometheus-release/SKILL.md` para fluxo de versionamento, commits e releases.
- Criada regra `AGENTS.md` para registro automático de alterações no `CHANGELOG.md`.

### Fixed
- Corrigida detecção de instalador em `installer/Launcher.cs` e `installer/bootstrap-tauri.ps1` para validar a versão esperada (`tauri.conf.json`/`package.json`) e a data de modificação do código-fonte antes de reutilizar instaladores, além de limpar versões antigas em `dist-installer/` ao recompilar.

### Removed
- Removida pasta residual `v2/data` após encerramento do processo `dev-server/server.mjs`.

## [1.0.1] - 2026-12-07

### Fixed
- Corrigido erro `spawn EINVAL` ao iniciar o Vite no Windows em modo desenvolvimento.

## [1.0.0] - 2026-12-07

### Added
- Release inicial da plataforma modular Prometheus (Tauri + servidor HTTP local + SQLite).
