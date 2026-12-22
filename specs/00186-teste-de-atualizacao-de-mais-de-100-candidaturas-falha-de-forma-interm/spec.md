# 00186 — Teste de atualização de mais de 100 candidaturas falha de forma intermitente na CI

Issue: https://github.com/gaydevs/gaydevs-platform/issues/186
Estado: fast-track Low Risk aprovado para implementação.
Fast-track risk: Low

## Objetivo

Teste de atualização de mais de 100 candidaturas falha de forma intermitente na CI.

## Escopo

- `frontend/src/features/applications/AdminApplicationsLive.test.tsx`. O componente está correto e não muda.
- `backend/composer.lock`: `league/commonmark` 2.10.12 → 2.11.1, incluído a pedido de um gdev em 2026-12-22. O aviso
  GHSA-3jp3-hwvj-8g9p (`>=2.6.0,<2.11.1`, severidade média) fazia o Backend Audit, e com ele o `CI Required`, falhar.

## Causa

Os testes congelam `setInterval`, e o `waitFor` do Testing Library usa esse mesmo `setInterval` para repetir a
verificação: sem mudança no DOM, ele não verifica de novo. O observer é registrado em um efeito, que não altera o DOM;
se o efeito roda depois da primeira verificação, a espera expira em 1000 ms. Em `nextRefresh`, `vi.getTimerCount()`
contava o intervalo do próprio `waitFor`, e a espera passava sem o intervalo do componente existir.

## Critérios de aceite

- A causa está explicada.
- O teste passa em muitas execuções repetidas sob carga de CPU.
- Nenhum teste é pulado, colocado em quarentena ou enfraquecido.
- A suíte completa do frontend passa.
- `composer audit` não aponta avisos e os testes do backend passam.
- O risco permanece no nível registrado ou é escalado antes de continuar.

## Aprovação

Fast-track aprovado por um gdev antes da implementação.
