# Tasks

Issue: https://github.com/gaydevs/gaydevs-platform/issues/156 · Plano: [plan.md](plan.md)

- [x] T001 Implementar: Desligar o review automático do CodeRabbit e mantê-lo disponível por comando.
  `.coderabbit.yaml` com `reviews.auto_review.enabled: false`, mantendo `inheritance: true`.
  `base_branches` e `ignore_title_keywords` continuam no arquivo e só valem se o review automático
  for religado. Review manual por `@coderabbitai review`, que funciona com ou sem review automático.
- [x] T002 Validar a mudança com os testes/verificações relevantes.
  Chaves e tipos conferidos no schema v2 do CodeRabbit (`additionalProperties: false` em cada nível).
  Confirmação no próprio PR: ele não deve receber review automático, e `@coderabbitai review` deve gerar review.

Tasks permanecem neste arquivo; não gerar Issues automaticamente.
