# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/207 · Spec: [spec.md](spec.md)
Fast-track risk: Medium

## Abordagem

- `scripts/sdd/status.mjs`: ler o Status atual sem falhar quando o card não existe
  (uso como fallback de Backlog). Se for Ready for Release: aceitar só In Progress;
  exigir `--human-approved` e blockers fechados, como hoje; exigir branch atual da Issue;
  `git fetch origin develop` e simular o merge da branch na `develop` com
  `git merge-tree --write-tree` (Git 2.38 ou mais novo): se o resultado não mudar a `develop`,
  recusar. Assim merge da `develop`, commit vazio e conteúdo já entregue não contam; conflito
  conta como trabalho próprio. Depois, comentar na Issue com o
  marcador `gaydevs-sdd:reentry`. Status Done/Rejected/Canceled é recusado.
- `scripts/sdd/release-sync.mjs`: antes de finalizar, não fechar e listar na saída a Issue
  que tenha PR aberto com `Refs #N`, PR da Issue mergeado na `develop` depois do release,
  ou esteja em In Progress com o marcador de retomada. Sem isso, o erro atual continua.
- `scripts/sdd/pr-sync.mjs`: PR já fechado vira no-op quando há outro PR aberto da Issue.
- `AGENTS.md` e `docs/development-workflow.md`: trazer a `develop` com merge commit,
  fazer as mudanças, mover para In Progress, `pr-create.mjs`; se a branch foi apagada,
  `git switch -c <mesmo-nome> origin/develop`. Tasks novas no mesmo `tasks.md`.
- Gates: o novo PR mantém o Risk da Issue; mudança de requisito volta aos gates de
  spec e plan.

## Registro de revisões (#31, ainda fora da develop)

Lido na branch do #31: `specIntegrity` só recusa registros novos em spec já mergeada
quando ela **não** é o trabalho do PR. A spec da própria Issue (branch e `Refs #N`) segue
por `evaluateSpec`, então o novo PR não é barrado por essa regra. A numeração continua no
mesmo diretório `reviews/`. Sem código desta Issue para isso.

## Validação

`node scripts/sdd/test.mjs` (sandbox, sem rede) e `git diff --check`.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Checkpoint Medium Risk aprovado; implementação autorizada.
