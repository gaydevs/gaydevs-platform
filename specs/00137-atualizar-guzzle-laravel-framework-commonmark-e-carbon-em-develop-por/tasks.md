# Tasks

Issue: https://github.com/gaydevs/gaydevs-platform/issues/137 · Plano: [plan.md](plan.md)

- [x] T001 Implementar: guzzle 8.3.1 → 8.7.0 (com psr7 3.6.1 e promises 3.2.0), laravel/framework v13.45.0 → v13.46.0,
  commonmark 2.10.7 → 2.10.12 e carbon 3.15.1 → 3.15.2 em `backend/composer.lock`.
- [x] T002 Validar a mudança com os testes/verificações relevantes.

Tasks permanecem neste arquivo; não gerar Issues automaticamente.

## Evidências (2026-12-14)

- Local: `composer validate` aprovado e `composer audit --locked` só com `laravel/pint` (desenvolvimento, fora do
  "Backend Audit", que usa `--no-dev`). Diff só nas seis entradas do lock.
- Suíte do backend local (SQLite): 161 passaram, 2 ignorados, 7 falharam em `GeoIpUpdateCommandTest`. As mesmas 7
  falham com o lock original de `develop`; dependem da configuração local do MaxMind.
- CI da PR #138 (commit `446a162`) aprovado: "Backend Audit", testes do backend (MySQL e SQLite), lint, frontend,
  SonarCloud, "Validate SDD PR contract" e "CI Required".
