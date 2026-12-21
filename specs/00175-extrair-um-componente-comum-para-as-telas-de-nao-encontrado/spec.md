# 00175 — Extrair um componente comum para as telas de não encontrado

Issue: https://github.com/gaydevs/gaydevs-platform/issues/175
Estado: fast-track Low Risk aprovado para implementação.
Fast-track risk: Low

## Objetivo

Três telas repetem a mesma marcação de 404 (página, candidatura e enquete). Passar a ter um componente só, sem mudar o comportamento.

## Escopo

- `components/NotFound.tsx` com título, id do título, destino, texto do link e `onNavigate`; nenhuma outra variação.
- Usá-lo em `NotFoundPage`, `ApplicationNotFound` e `PollNotFound`.
- Empilhado no PR #173 (#139), que criou a terceira cópia.

## Critérios de aceite

- O HTML renderizado das três telas é o mesmo de antes (classes, ids, `aria-labelledby`, textos) e a navegação continua interna.
- Os testes existentes passam sem alterar asserções.
- `npm run typecheck` e `npm run lint` passam.

## Aprovação

Fast-track Low Risk aprovado por um gdev antes da implementação.
