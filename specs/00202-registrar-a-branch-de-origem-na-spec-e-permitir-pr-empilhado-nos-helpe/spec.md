# 00202 — Registrar a branch de origem na spec e permitir PR empilhado nos helpers SDD

Issue: https://github.com/gaydevs/gaydevs-platform/issues/202
Estado: fast-track Low Risk aprovado para implementação.
Origem: develop
Fast-track risk: Low

## Objetivo

Tornar determinística a branch de origem de um trabalho SDD: a spec grava `Origem:` e os helpers (`from-issue`, `pr-create`, `pr-check`, `pr-sync`) passam a suportar PR empilhado.

## Escopo

- Linha `Origem:` (`develop` ou branch de trabalho) em toda spec nova (template normal e fast-track).
- `from-issue --start --base BRANCH`: branch nasce de `origin/BRANCH` (precisa existir no remoto) e grava `Origem: BRANCH`.
- `pr-create`: base do PR = `Origem:`; recusa spec nova sem `Origem:` (salvo `Dispensa de origem: GDEV; DATA; REFERÊNCIA`).
- `pr-check`/`validatePrContract`: aceita base `develop` ou a origem declarada; spec adicionada sem `Origem:` é recusada. O workflow `sdd-pr-check` passa a rodar também para PRs contra branches de trabalho.
- `pr-sync`: PR empilhado mergeado na branch-mãe não move o card.
- Docs (`development-workflow.md`, `AGENTS.md`).

Fora do escopo: regras de escopo do `/sdd-review` (REQ-049/050/052/053, Issue #31) e `review-check`. Nesta `develop` o `/sdd-review` ainda não existe; a leitura de `Origem:` por ele fica para quando entrar, reutilizando `parseOrigin` de `core.mjs`.

## Critérios de aceite

- Spec nova criada pelos helpers sempre tem `Origem:`.
- Spec nova sem `Origem:` é recusada por `pr-create` e `pr-check` (e pelo `review-check` quando existir), salvo dispensa de gdev.
- `from-issue --start --base BRANCH` cria a branch a partir de `BRANCH` e grava `Origem: BRANCH`.
- PR aberto por `pr-create` numa branch empilhada aponta para a branch-mãe e o `pr-check` o aceita.
- Com a base já em `develop`, o `pr-check` continua verde.
- Testes da sandbox cobrem os casos, sem rede (`scripts/sdd/origin.test.mjs`).

## Aprovação

Fast-track aprovado por um gdev antes da implementação.
