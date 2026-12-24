# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/195 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

Aplicar a menor alteração necessária para atender a Issue, preservando lock, claim, cota,
estados da fila e o contrato do e-mail. `process()` calcula o horário devido em
`APP_TIMEZONE`, não envia antes de 09:00 e consulta `sent_at` para limitar o resumo a
uma entrega por dia. O scheduler passa a verificar a fila a cada cinco minutos.

## Validação

Executar os testes diretamente relacionados, lint PHP, `git diff --check` e a revisão
incremental da branch com `sdd-review`.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
