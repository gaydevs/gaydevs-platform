# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/209 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

Aplicar a menor alteração necessária para atender a Issue, preservando os contratos existentes.

## Validação

Executar os testes diretamente relacionados e verificações de integridade do diff.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.

## Detalhe da atualização

`composer update egulias/email-validator league/commonmark nesbot/carbon nette/utils`,
somente no `backend/composer.lock`: `egulias/email-validator` 4.0.4 → 4.0.7,
`league/commonmark` 2.11.1 → 2.12.1, `nesbot/carbon` 3.15.2 → 3.17.0 e
`nette/utils` 4.1.6 → 4.1.7. Validação: `composer audit`, `composer lint` e
`composer test`.
