# Tasks

Issue: https://github.com/gaydevs/gaydevs-platform/issues/132 · Plano: [plan.md](plan.md)

- [x] T001 Implementar: `maxBuffer` em `run()` de `scripts/sdd/core.mjs`.
- [x] T002 Validar a mudança com os testes/verificações relevantes.

Tasks permanecem neste arquivo; não gerar Issues automaticamente.

## Evidências (2026-12-08, Windows, Node 24)

- Teste novo falhou antes da correção com `spawnSync ... ENOBUFS` e passa depois dela.
- `node scripts/sdd/test.mjs`: 120 testes, 119 aprovados. A falha restante,
  `release-sync: falls back only for merged work PRs without merge_commit_sha in the list`, acontece também em
  `develop` limpo (f745261), sem esta mudança, e não tem relação com ela.
- `node scripts/sdd/pr-check.mjs 121` com o script corrigido (só leitura): "PR #121: contrato SDD válido para Issue
  #113. Spec: 00113." Com o script de `develop`, o mesmo comando termina com `ENOBUFS`.
