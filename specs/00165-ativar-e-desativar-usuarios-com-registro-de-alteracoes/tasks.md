# Tasks

Issue: https://github.com/gaydevs/gaydevs-platform/issues/165 · Plano: [plan.md](plan.md)

## Backend

- [x] T001 Migração: `users.row_version` e tabela `user_change_logs` (índices, FKs `restrictOnDelete`, `down()` que preserva histórico).
- [x] T002 Model `UserChangeLog` imutável com observação de IP/dispositivo; `User` com `row_version` e relação de log.
- [x] T003 `EditableUserFields` + `StatusField` (validação, regras de auto-desativação e último admin, `describe`).
- [x] T004 `AuthenticatedSessionManager::endSessionsFor` público, reaproveitando `endAllWebSessions`.
- [x] T005 `UserChangeService::apply` (transação, lock, `row_version`, diff, `operation_id`, idempotência por `event_key`, encerramento de sessões).
- [x] T006 Controller, FormRequest e rotas `GET/GET/PATCH /admin/users` sob `EnsureUserIsActive` + `EnsureUserIsAdmin`.
- [x] T007 Garantir que usuário inativo não autentica (OTP) e restaura ao reativar.
- [x] T008 Testes de backend da matriz do plano, incluindo campo fictício (RF10) e rollback do log.

## Frontend

- [x] T009 `routes.ts`, `.htaccess` e `App.tsx` para a página `members`.
- [x] T010 `MemberPicker` compartilhado + `useMemberList` (refresh de 15s, esqueleto, vazio, erro) com testes.
- [x] T011 `membersApi.ts`, `AdminMembers` (gate login/restrito), ficha, confirmação de status e histórico.
- [x] T012 Testes de frontend (lista, ficha, confirmação, histórico, 401/403/409, mobile).

## Validação

- [ ] T013 `php artisan test`, `npm test`, `tsc`, eslint, build e `node scripts/sdd/test.mjs`; conferir a interface em mobile e desktop.

Tasks permanecem neste arquivo; não gerar Issues automaticamente.
