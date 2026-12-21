# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/175 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

Mover a marcação repetida para `components/NotFound.tsx`. As três telas continuam existindo como invólucros com seus textos, para que os pontos de uso não mudem. `SectionHeading` e `ActionLink` não servem: usam `h2` e não têm navegação interna.

## Validação

Suíte dos arquivos que renderizam as três telas, typecheck e lint.

## Aprovação

Fast-track aprovado por um gdev antes da implementação, enquanto o risco permanecer Low.
