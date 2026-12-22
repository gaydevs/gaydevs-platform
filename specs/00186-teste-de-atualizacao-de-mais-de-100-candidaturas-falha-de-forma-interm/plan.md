# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/186 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

- Usar `vi.waitFor`, que repete a verificação com timers reais, nas esperas por `intersect` dos dois testes que
  congelam `setInterval` e no helper `nextRefresh`. Cada verificação avança os timers falsos em 50 ms; uma espera
  avança no máximo cerca de 1 s, longe dos 15 s da atualização automática.
- Dar ao teste de mais de 100 candidaturas um limite explícito de 20 s.
- No laço desse teste, esperar os cards pelo texto. `getAllByRole` a cada página recalculava os estilos de todos os
  links e consumia a maior parte do tempo (7 de cerca de 9 s em uma CPU a 500 MHz); sem isso, o limite de 20 s ainda
  estourava sob carga. A verificação final por papel e quantidade dos links (110) continua igual.
- Atualizar só `league/commonmark` no lock (`composer update league/commonmark`), dentro do `^2.8.1` que o
  `laravel/framework` já exige; nenhum outro pacote muda.

## Validação

- Atrasar de propósito o callback do observer em 60 ms (cópia temporária) e comparar a versão original com a nova.
- Repetir os testes afetados sob carga de CPU.
- Lint, typecheck e suíte completa do frontend (na CI do PR).
- `composer audit` e testes do backend.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
