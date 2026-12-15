# Tasks

Issue: https://github.com/gaydevs/gaydevs-platform/issues/142 · Plano: [plan.md](plan.md)

- [x] T001 Implementar: Teste do release-sync na sandbox SDD lê o argumento errado e falha sempre. A conferência da listagem paginada passa a buscar o argumento `X-GitHub-Api-Version` em vez de ler o último argumento (`--slurp`); a conferência da linha 48, de uma chamada não paginada, ficou como estava.
- [x] T002 Validar a mudança com os testes/verificações relevantes. Em 2026-12-15: o teste passa; desligando a segunda listagem em `core.mjs` ele volta a falhar (mutação desfeita); `node scripts/sdd/test.mjs` com 120 de 120 aprovados.

Tasks permanecem neste arquivo; não gerar Issues automaticamente.
