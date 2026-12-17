# 00145 — Atualizar dependências do frontend e backend por alertas de segurança

Issue: https://github.com/gaydevs/gaydevs-platform/issues/145
Fast-track risk: Low

## Objetivo

Corrigir os alertas 24 e 28 do Dependabot em cross-spawn e o alerta adicional GHSA-3924-r96c-gp9w em minimatch identificado na auditoria do frontend.

## Aceite

Instalação reproduzível, auditoria incluindo desenvolvimento sem os alertas, lint, testes e build aprovados. Confirmar os alertas na branch padrão após a release.

## Decisão

Em 16/12/2026, o solicitante pediu fast-track e confirmou a continuidade após a proposta Low. Ambas as mudanças são compatíveis com as faixas existentes de ferramentas de desenvolvimento. Reavaliar se houver mudança no comportamento da aplicação.

## Backend incluído em 16/12/2026

O solicitante incluiu a correção do Backend Audit da PR #146 nesta mesma issue. As atualizações PHP são patches compatíveis, sem mudança de contratos ou configuração. Exigir auditoria completa do Composer sem alertas e validar lint e testes com SQLite e MySQL na CI.
