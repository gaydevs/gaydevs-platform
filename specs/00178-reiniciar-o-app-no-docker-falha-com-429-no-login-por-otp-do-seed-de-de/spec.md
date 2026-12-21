# 00178 — Reiniciar o app no Docker falha com 429 no login por OTP do seed

Issue: https://github.com/gaydevs/gaydevs-platform/issues/178
Estado: fast-track Low Risk aprovado para implementação.
Fast-track risk: Low

## Objetivo

Reiniciar o `app` no ambiente Docker de desenvolvimento não pode falhar porque o seed
esgotou as cotas de rate limit, somando reinícios e logins manuais.

## Escopo

Somente os seeds de desenvolvimento, que recusam rodar fora do ambiente local. Os
limites e o código das requisições reais não mudam.

## Critérios de aceite

- O seed roda com as cotas reais já esgotadas.
- O seed não consome nem zera os contadores reais; quem estava bloqueado continua.
- Vários reinícios seguidos, com logins manuais, mantêm o `app` healthy.

## Aprovação

gdev `luvittor`, 2026-12-21, na sessão de trabalho: "Aprovo Low Risk".
