# 00137 — Atualizar guzzle, laravel/framework, commonmark e carbon em develop por alertas de segurança

Issue: https://github.com/gaydevs/gaydevs-platform/issues/137
Estado: fast-track Low Risk aprovado para implementação.
Fast-track risk: Low

## Objetivo

Tirar `develop` das versões afetadas por alertas de segurança novos em dependências do backend. Com elas o
"Backend Audit" falha e o "CI Required" fica vermelho em toda PR para `develop` (por exemplo, a #121):

- `guzzlehttp/guzzle` 8.3.1 (corrigido a partir da 8.6.4);
- `laravel/framework` v13.45.0 (alertas de 2026-12-09, corrigidos na 13.46.0);
- `league/commonmark` 2.10.7 (corrigido a partir da 2.10.8);
- `nesbot/carbon` 3.15.1 (corrigido depois da 3.15.1).

## Escopo

Em `backend/composer.lock`: `guzzlehttp/guzzle` 8.7.0, `laravel/framework` v13.46.0, `league/commonmark` 2.10.12 e
`nesbot/carbon` 3.15.2, mais `guzzlehttp/psr7` 3.6.1 e `guzzlehttp/promises` 3.2.0, exigidos pela versão nova do
guzzle. Sem `composer.json`, sem outras dependências e sem mudança de código.

Fica de fora: `laravel/pint` (só desenvolvimento, alerta médio). O "Backend Audit" instala com `--no-dev` e não o
considera.

## Critérios de aceite

- `composer audit --locked --no-dev` sem alertas.
- "Backend Audit", testes do backend (MySQL e SQLite) e "CI Required" verdes na PR.
- O risco permanece no nível registrado ou é escalado antes de continuar.

## Aprovação

Fast-track Low Risk aprovado pelo gdev solicitante em 2026-12-14, antes da implementação, em conversa com o agente
durante o QA da PR #121 ("aprovado, tech debt low risk, segue com os dois").
