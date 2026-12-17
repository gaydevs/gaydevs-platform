# Tasks

Issue: https://github.com/gaydevs/gaydevs-platform/issues/150 · Plano: [plan.md](plan.md)

- [x] T001 Implementar: Pular o review automático do CodeRabbit nos PRs de release.
  `.coderabbit.yaml` na raiz com `inheritance: true` (mantém as configurações do painel) e
  `reviews.auto_review.ignore_title_keywords: ["release:"]`, mais `base_branches: ["develop"]`:
  sem ele o CodeRabbit só revisa automaticamente PRs para a branch padrão (`main`), e os PRs de
  trabalho para `develop` eram pulados ("Auto reviews are disabled on base/target branches other than
  the default branch", como em #143, #146 e #148).
- [x] T002 Validar a mudança com os testes/verificações relevantes.
  Campos conferidos no schema v2 do CodeRabbit; o review automático deste PR para `develop`
  confirma que PRs de trabalho continuam revisados.

Tasks permanecem neste arquivo; não gerar Issues automaticamente.
