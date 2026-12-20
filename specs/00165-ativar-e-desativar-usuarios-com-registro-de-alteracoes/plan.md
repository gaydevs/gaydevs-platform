# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/165 · Spec: [spec.md](spec.md)
Fast-track risk: Medium

## Abordagem

Serviço único no backend que aplica alterações de campos de usuário e grava o log na
mesma transação; API admin fina sobre ele; tela admin no frontend com seleção de gdevs
extraída para componente compartilhado. Padrões reaproveitados: `applicant_events`
(log com ator, `event_key` único e observação de IP), `EnsureUserIsAdmin`,
`AuthenticatedSessionManager`, `AdminApplications` (gate de login/restrito).

## Modelo de dados

Migração única (`down()` recusa apagar histórico, como em `applicant_events`):

- `users.row_version` unsigned integer, default 1.
- `user_change_logs`: `id`, `operation_id` uuid, `event_key` string, `user_id` FK users,
  `actor_user_id` FK users, `field` string(64), `old_value`/`new_value` json null, `reason`
  string(255) null, `visitor_observation_id` FK null, `occurred_at`.
  `UNIQUE (user_id, event_key, field)`; índices `(user_id, occurred_at, id)` e `(operation_id)`.
  FKs `restrictOnDelete`; sem `updated_at`.
- Model `UserChangeLog` imutável (`updating`/`deleting` lançam exceção) e preenche
  `visitor_observation_id` na criação, como `ApplicantEvent`.

## Backend

- `App\Services\UserChanges\EditableUserFields`: registro de definições (`UserField`:
  nome, regras de validação, `authorize(actor, target, novoValor)`, `describe(old, new)`).
  Só `StatusField` registrado; cobre RF7 (auto-desativação, último admin) e recusa com
  erros de domínio mapeados para 422.
- `App\Services\UserChanges\UserChangeService::apply(target, actor, changes, expectedVersion, eventKey, reason)`:
  transação com `lockForUpdate` no alvo (e nos admins ativos ao desativar um admin);
  confere `row_version` (conflito → 409); calcula o diff e, se vazio, devolve o estado sem
  gravar; senão atualiza, incrementa `row_version` e insere um log por campo com o mesmo
  `operation_id`. `event_key` repetido do mesmo usuário devolve o resultado anterior (a
  restrição única cobre a corrida). Ao desativar, encerra sessões via método novo e público
  em `AuthenticatedSessionManager` (`endSessionsFor(User, 'user_deactivated')`, reaproveitando
  `endAllWebSessions`), dentro da transação.
- Rotas sob `auth:sanctum` + `EnsureUserIsActive` + `EnsureUserIsAdmin`:
  `GET /admin/users`, `GET /admin/users/{id}` (dados + histórico, mais recente primeiro),
  `PATCH /admin/users/{id}` (`changes`, `expected_version`, `event_key`, `reason`; rejeita
  `actor_user_id`, `user_id`, `id`, `row_version` no corpo). `Cache-Control: private, no-store`.
  E-mail não é retornado nesta etapa.
- Confirmar em `VerifyLoginOtp`/`RequestLoginOtp` que usuário inativo não autentica; se faltar,
  recusar ali (teste de regressão).
- Limitação registrada: alterações de `users.status` fora da aplicação (seeders, console)
  não geram log; um guard no model `User` fica para quando houver edição de campos sensíveis.

## Frontend

- `routes.ts` (`members`, com `id` opcional) e `public/.htaccess`; `App.tsx` renderiza `AdminMembers`. A API e o model seguem `users` (`/admin/users`).
- `components/MemberPicker.tsx`: cards (iniciais, nome, texto/badge secundário opcional),
  esqueleto, vazio e erro; `useMemberList` com refresh a cada 15s e ao voltar à aba, como a
  lista das Anotações. As Anotações (#115) adotam o componente quando forem retomadas.
- `features/members/`: `membersApi.ts`, `AdminMembers.tsx` (gate de login/restrito como
  `AdminApplications`), ficha com `ConfirmDialog` para ativar/desativar, histórico, estados de
  carregamento/erro e tratamento de 409 (recarregar). `event_key` gerado por ação do usuário.

## Validação

- Backend (Feature): autorização (não logado, não admin, admin inativo), listagem com inativos,
  ativar/desativar com log único, idempotência, no-op sem log, rollback se o log falha, autor
  forjado, auto-desativação e último admin, conflito de versão, encerramento de sessões, login
  bloqueado/restaurado, campo fictício registrado (RF10), imutabilidade do log.
- Frontend (Vitest): lista, ficha, confirmação, histórico, 403/401/409, esqueletos, `MemberPicker`.
- `php artisan test`, `npm test`, `tsc`, eslint e build do frontend.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Checkpoint Medium Risk aprovado; implementação autorizada.
