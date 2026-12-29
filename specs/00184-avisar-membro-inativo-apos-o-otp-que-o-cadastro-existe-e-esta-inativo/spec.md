# 00184 — Avisar membro inativo, após o OTP, que o cadastro existe e está inativo

Issue: https://github.com/gaydevs/gaydevs-platform/issues/184
Estado: fast-track Low Risk aprovado para implementação.
Fast-track risk: Low

## Objetivo

Avisar membro inativo, após o OTP, que o cadastro existe e está inativo.

## Escopo

Seguir estritamente a Issue, sem ampliar o escopo.

- Só a resposta de `POST /applications/verify` (depois do OTP aceito) e a tela de candidatura mudam.
- Fora do escopo: reativação automática, login de membros e membros ativos.

## Critérios de aceite

- Membro inativo que valida o OTP vê o aviso de cadastro inativo, com o botão de WhatsApp.
- Membro ativo continua vendo a tela atual (`status: member`).
- Com código errado ou expirado a resposta não revela a situação do cadastro.
- Nenhuma candidatura ou sessão é criada para o membro inativo.
- O risco permanece no nível registrado ou é escalado antes de continuar.

## Aprovação

Fast-track aprovado por um gdev antes da implementação.
