# 00134 — Atualizar laravel/framework para 13.45.0 em develop

Issue: https://github.com/gaydevs/gaydevs-platform/issues/134
Estado: fast-track Low Risk aprovado para implementação.
Fast-track risk: Low

## Objetivo

Tirar `develop` das versões de `laravel/framework` afetadas pelos alertas de segurança de 2026-12-03 e 2026-12-04
(anteriores à 13.43.0 e, em um caso, à 13.44.1). Com a v13.42.0 o "Backend Audit" falha e o "CI Required" fica
vermelho em toda PR para `develop`.

## Escopo

Só `laravel/framework` de v13.42.0 para v13.45.0 em `backend/composer.lock`, a mesma versão já usada e testada na
branch da 00113. Sem outras dependências, sem `composer.json` e sem mudança de código.

## Critérios de aceite

- `composer audit --locked` sem alertas.
- "Backend Audit", testes do backend (MySQL e SQLite) e "CI Required" verdes na PR.
- O risco permanece no nível registrado ou é escalado antes de continuar.

## Aprovação

Fast-track Low Risk aprovado pelo gdev Luciano Vettoretti em 2026-12-08, antes da implementação, em conversa com o
agente durante o QA da PR #121 ("aprovado, tech debt low risk, segue").
