# Tasks

Issue: https://github.com/gaydevs/gaydevs-platform/issues/144 · Plano: [plan.md](plan.md)

- [ ] T001 Guarda de ambiente local compartilhada e teste de recusa fora de `local`.
- [ ] T002 Admins fixos fictícios no `DevelopmentUserSeeder`, sem variáveis novas no `.env`, com teste.
- [ ] T003 Estender `DevelopmentUserSeeder` (admin de teste, membro de candidatura aprovada).
- [ ] T004 Incluir `ApplicantDemoSeeder` no `DatabaseSeeder` e garantir idempotência.
- [ ] T005 Seeds pelo próprio sistema: `LocalBrowser`/`Clock`, `DevelopmentActivitySeeder` (logins, sessões, visitas, preferências e tabelas do framework) e `DevelopmentPollSeeder` (oito tipos de enquete, abertas e encerradas, votos trocados e retirados).
- [ ] T005a Mais usuários (admin/member, ativos/inativos) e candidaturas em todos os estados, com nomes masculinos fictícios; decisões pelo serviço.
- [ ] T006 Teste Pest de coerência: textos sincronizados e aceites nas versões atuais.
- [ ] T007 Documentar o passo a passo no `backend/README.md`.
- [ ] T008 Validar: suíte Pest, `migrate:fresh --seed` em banco vazio e login admin por OTP.

Tasks permanecem neste arquivo; não gerar Issues automaticamente.
