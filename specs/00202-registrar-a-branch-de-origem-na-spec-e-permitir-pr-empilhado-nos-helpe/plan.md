# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/202 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

- `core.mjs`: `parseOrigin`/`originRequirement`; `validatePrContract` só aceita base ≠ `develop` se igual à `Origem:` da spec (lida do head do PR pela API de contents quando a spec é do PR, pois o workflow faz checkout da base). `requireBase` explícito (release-sync) continua estrito.
- `from-issue.mjs`: `--base`; `pr-create.mjs`: base = origem; `pr-sync.mjs`: merge em branch-mãe é no-op.
- Template e spec de fast-track ganham `Origem:`; `fake-gh` aceita outras bases e `contents`.
- Retarget do PR filho após o merge da mãe: comportamento do GitHub ao apagar a branch-mãe (sem helper).

## Validação

Executar os testes diretamente relacionados e verificações de integridade do diff.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
