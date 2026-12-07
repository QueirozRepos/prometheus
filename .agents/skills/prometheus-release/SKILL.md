---
name: prometheus-release
description: >-
  Use this skill when the user asks to commit changes, bump the project version,
  generate release notes, or publish a new release/tag of Prometheus.
---

# Prometheus Release & Commit Workflow

Siga este fluxo enxuto para commits, versionamento e releases do **Prometheus**.

## 1. Notas de Alteração (`CHANGELOG.md`)
- Antes de commitar ou gerar uma release, revise `CHANGELOG.md` na seção `## [Unreleased]`.
- Se houver alterações ainda não registradas, adicione-as em tópicos curtos (`Added`, `Changed`, `Fixed`, `Removed`).
- Ao fechar uma release `vX.Y.Z`, mova os itens de `[Unreleased]` para `## [X.Y.Z] - YYYY-MM-DD` e deixe `## [Unreleased]` vazio para o próximo ciclo.

## 2. Validação Pré-Commit
Execute o build para garantir que TypeScript e Vite compilam sem erros:
```bash
npm run build
```

## 3. Versionamento Semântico
O projeto usa `scripts/bump-version.mjs` para sincronizar `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` e `src-tauri/Cargo.lock`:

- **Apenas atualizar arquivos de versão:**
  ```bash
  npm run release -- <patch|minor|major|X.Y.Z>
  ```
- **Atualizar versão + commit + tag automaticamente:**
  ```bash
  npm run release -- <patch|minor|major|X.Y.Z> --commit
  ```

## 4. Padrão de Commit e Publicação
- Use Conventional Commits concisos (ex.: `feat(plugin): ...`, `fix(server): ...`, `chore(release): vX.Y.Z`).
- Para publicar a release no GitHub (após `git add` e `git commit` do `CHANGELOG.md` e demais arquivos):
  ```bash
  git push origin main --tags
  ```
- Se o usuário pedir notas isoladas para copiar no GitHub Releases, gere ou exiba apenas o bloco da versão `vX.Y.Z` do `CHANGELOG.md`.
