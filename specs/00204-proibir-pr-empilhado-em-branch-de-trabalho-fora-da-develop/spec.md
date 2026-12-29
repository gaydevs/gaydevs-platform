# 00204 — Proibir PR empilhado em branch de trabalho fora da develop

Issue: https://github.com/gaydevs/gaydevs-platform/issues/204
Estado: fast-track Low Risk aprovado para implementação.
Fast-track risk: Low

## Objetivo

Proibir PR empilhado em branch de trabalho fora da develop.

## Escopo

Seguir estritamente a Issue, sem ampliar o escopo.

## Critérios de aceite

- `sdd-pr-check` e `pr-create.mjs` recusam um PR ou branch que traz a spec de outro
  trabalho ausente na `develop`, com mensagem que explica a alternativa.
- Spec de outro trabalho que já está na `develop` não conta.
- Trazer a `develop` para a branch com merge commit não conta como empilhamento.
- Um PR sem spec de outra branch não muda de comportamento.
- Os testes da sandbox cobrem esses casos, sem rede e sem recursos reais.
- O risco permanece no nível registrado ou é escalado antes de continuar.

## Aprovação

Fast-track aprovado por um gdev antes da implementação.
