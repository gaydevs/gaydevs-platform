# 00180 — Atualizar libphonenumber-for-php no develop pelo advisory GHSA-3cvc-gvcf-v335

Issue: https://github.com/gaydevs/gaydevs-platform/issues/180
Estado: fast-track Low Risk aprovado para implementação.
Fast-track risk: Low

## Objetivo

Atualizar libphonenumber-for-php no develop pelo advisory GHSA-3cvc-gvcf-v335.

## Escopo

Seguir estritamente a Issue, sem ampliar o escopo.

## Critérios de aceite

- `composer audit` em `backend` não reporta advisories.
- `backend/composer.lock` fixa `giggsey/libphonenumber-for-php` 9.0.46 ou superior dentro da 9.x.
- `composer test` e `node scripts/sdd/test.mjs` passam.
- O risco permanece no nível registrado ou é escalado antes de continuar.

## Aprovação

Fast-track aprovado por um gdev antes da implementação.
