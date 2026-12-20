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

## Complementos pedidos na revisão

- [x] T017 Área renomeada para membros (`/gdevs/members`, ícone próprio); componentes compartilhados
  (`MemberAvatar`, `MemberCard`, `ChangeHistory`, `Tag`/`TagList`, `FilterTabs`); tags da ficha
  (admin, desde, inativo desde, último acesso, com `profile` na API);
  filtro ativos/inativos na lista, igual ao das candidaturas.

## Testes das áreas afetadas pelos componentes compartilhados

Áreas tocadas: **membros** (lista, abas, ficha, tags, avatar, histórico, ícone), **candidaturas**
(abas agora em `FilterTabs`), **enquetes** (seletores `.tag`/`.poll-tag` em `global.css`) e o
**menu da conta** (link "membros").

- [x] T014 Testes automatizados sem navegador (Vitest e Pest):
  - Vitest: `components/` (`ChangeHistory`, `MemberCard`, `Tag`, `FilterTabs`, `MemberPicker`,
    `AccountHeader`), `features/members/`, `features/applications/` (abas, contagens, esqueleto,
    troca de aba), `PollsPage`/`PollDetail` (tags de múltipla escolha, opções abertas e criador),
    `App.test.tsx` e `routes.test.ts`.
  - Pest: `AdminUserChangesTest` (perfil da ficha, lista enxuta, permissões) e `DevelopmentSeedTest`.
  - Rodar com `--maxWorkers=2 --testTimeout=30000` quando a máquina estiver cheia.
- [ ] T015 Testes automatizados com navegador e capturas de tela (Playwright). O repositório
  ainda não tem Playwright: antes de começar, um gdev decide se entra como devDependency do
  frontend. Cenários, no stack Docker com o seed de desenvolvimento e um admin:
  - `/gaydevs/platform/members` (ativos), `/gaydevs/platform/members?status=inactive` e a aba "inativos" sumindo quando não há inativos;
  - `/gaydevs/platform/members/:id` de um admin e de um inativo (tags, histórico, confirmação de status);
  - `/gaydevs/platform/applicants` com as abas (contagens, troca de aba, esqueleto);
  - `/gaydevs/platform/polls/:slug` (tags da enquete) e o menu da conta aberto (link "membros");
  - capturas em 390×844 (mobile) e 1280×800 (desktop), comparadas com as de antes da mudança
    quando existirem; capturas ficam fora do git, salvo decisão em contrário.
- [ ] T016 Roteiro humano simplificado (10 minutos, num admin, em celular e computador):
  1. Menu da conta: aparece "membros" ao lado de "candidaturas"; some para quem não é admin.
  2. `/gaydevs/platform/members`: lista em ordem alfabética, avatar com iniciais legíveis, abas "ativos" e
     "inativos" com contagem; sem inativos, a aba "inativos" não aparece.
  3. Abrir um membro: tags ("admin", "desde mm/aaaa", "inativo desde", "último acesso") fazem sentido;
     o botão "ver candidatura" na lateral (só para quem veio de uma candidatura) abre a candidatura.
  4. Desativar e reativar um membro (com motivo): o histórico ganha as entradas, a aba muda
     de contagem e a pessoa desativada é deslogada.
  5. `/gaydevs/platform/applicants`: as abas continuam iguais (cores, contagem, troca de aba).
  6. Abrir uma enquete: as tags continuam com o mesmo visual.
  7. Conferir que nada quebra em tela estreita (menu, abas quebrando linha, título da ficha).

