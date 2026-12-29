# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/204 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

Uma pasta `specs/NNNNN-*` de ID diferente do `Refs`, ausente na `develop`, indica empilhamento.
A regra fica em `core.mjs`. O `pr-check` usa os arquivos do PR e só consulta as specs da
`develop` quando há pasta de outro ID; o `pr-create` usa `git diff origin/develop...HEAD`.
`validatePrContract` não muda, para não afetar `pr-sync` e `release-sync`.

## Validação

Executar os testes diretamente relacionados e verificações de integridade do diff.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
