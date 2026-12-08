# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/132 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

`run()` passa `maxBuffer: 256 MiB` ao `spawnSync`. Cobre com folga a maior resposta paginada de
`pulls/{n}/files` (até 3000 arquivos) sem mudar o comportamento das demais chamadas. A sandbox já repassa as opções
do `spawnSync` ao processo real (`sandbox/guard.cjs`), então o teste exercita o mesmo caminho.

## Validação

- Teste novo em `pr-check.test.mjs`: dois arquivos com patches de 1,5 MB cada; o check valida o contrato sem escrita.
- `node scripts/sdd/test.mjs` completo.
- Leitura real, sem escrita: `node scripts/sdd/pr-check.mjs 121` com o script corrigido.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
