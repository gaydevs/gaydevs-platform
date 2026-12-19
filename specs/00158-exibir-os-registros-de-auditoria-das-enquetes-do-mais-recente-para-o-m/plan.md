# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/158 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

Inverter apenas a comparação de horários no PollAuditPayloadBuilder. Manter o desempate por tipo e conferir a ordem após aplicar e remover filtros.

## Validação

Executar PollsTest no backend, os testes de enquetes no frontend e git diff --check.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
