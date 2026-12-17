# 00132 — Check sdd-pr-check falha com ENOBUFS em PRs com diff grande

Issue: https://github.com/gaydevs/gaydevs-platform/issues/132
Estado: fast-track Low Risk aprovado para implementação.
Fast-track risk: Low

## Objetivo

O check "Validate SDD PR contract" valida o contrato da PR qualquer que seja o tamanho do diff. Hoje `run()` em
`scripts/sdd/core.mjs` usa o limite padrão de saída do `spawnSync` (1 MiB), e a lista de arquivos da PR #121, com os
patches, tem cerca de 1,05 MB: o script termina com `ENOBUFS` sem validar nada.

## Escopo

Só o limite de saída de `run()`, usado por todas as chamadas ao `gh` e ao `git` dos scripts SDD. Sem mudança no
contrato validado, nos endpoints consultados ou no workflow.

## Critérios de aceite

- `run()` aceita saídas bem acima de 1 MiB.
- A sandbox SDD tem um teste de `pr-check` com lista de arquivos acima de 1 MiB.
- Depois do merge em `develop`, o check da PR #121 roda de novo e valida o contrato.
- O risco permanece no nível registrado ou é escalado antes de continuar.

## Aprovação

Fast-track Low Risk aprovado pelo gdev Luciano Vettoretti em 2026-12-08, antes da implementação, em conversa com o
agente durante o QA da PR #121 ("aprovado, segue como low risk").
