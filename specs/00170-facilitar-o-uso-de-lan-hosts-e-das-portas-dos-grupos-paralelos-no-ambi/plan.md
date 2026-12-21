# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/170 · Spec: [spec.md](spec.md)
Fast-track risk: Medium

## Abordagem

A Parte A está entregue (commit `3b7ce9f`). A Parte B muda só o ambiente Docker de desenvolvimento:

1. `frontend/compose.yaml`: `VITE_ALLOWED_HOSTS: ${LAN_HOSTS:-*}`, de modo que, sem `LAN_HOSTS`, o contêiner libera qualquer host. Fora do Docker o padrão continua vazio (decisão 1, padrão; no opt-in o padrão do compose permanece vazio e `LAN_HOSTS=*` liga a liberação).
2. `frontend/vite.config.ts`: quando `VITE_ALLOWED_HOSTS` contém `*`, usar `server.allowedHosts: true`; a dica do Vite continua para listas fechadas.
3. `backend/docker/entrypoint.sh`: com a liberação ativa, acrescentar `*:${FRONTEND_PORT}` ao `SANCTUM_STATEFUL_DOMAINS` (só no contêiner) e registrar isso no log.
4. READMEs e `.env.example`: descrever a opção, o aviso do RB4 e o uso só em rede de confiança.

## Validação

`docker compose config` com e sem `.env`; stack em porta alternativa com login por OTP por um host fora de qualquer lista; Vite continua bloqueando hosts quando `LAN_HOSTS` lista nomes; `node scripts/sdd/test.mjs`; lint do frontend.

## Aprovação

Pendente do checkpoint humano do Medium Risk. Checkpoint Medium Risk aprovado; implementação autorizada.
