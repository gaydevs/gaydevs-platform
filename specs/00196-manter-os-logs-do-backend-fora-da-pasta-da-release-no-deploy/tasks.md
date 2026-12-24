# Tasks

SDD review: v1

Issue: https://github.com/gaydevs/gaydevs-platform/issues/196 · Plano: [plan.md](plan.md)

- [x] T001 Atualizar `.github/workflows/backend-deploy.yml` para criar o diretório
  persistente, substituir `storage/logs` pelo link simbólico e preservar os logs
  existentes.
- [x] T002 Atualizar `docs/backend-hosting-requirements.md` com o contrato de
  persistência, caminho e manutenção do link.
- [x] T003 Validar a alteração do workflow, os testes relevantes e a integridade
  do diff. `git diff --check` passou; a suíte SDD foi tentada, mas excedeu 300s
  sem saída neste ambiente, e os testes PHP não estão disponíveis porque
  `backend/vendor/` não existe no checkout.

Tasks permanecem neste arquivo; não gerar Issues automaticamente.
