# 00170 — Facilitar o uso de LAN_HOSTS e das portas dos grupos paralelos no ambiente Docker

Issue: https://github.com/gaydevs/gaydevs-platform/issues/170
Estado: fast-track Medium Risk com checkpoint humano aprovado.
Fast-track risk: Medium

## Objetivo

Tornar menos moroso e menos sujeito a erro subir stacks Docker de desenvolvimento em paralelo e abri-los por nome de máquina ou IP da rede, sem editar arquivos versionados.

## Contexto

Um segundo stack aberto por nome de máquina falhou no login ("Não foi possível iniciar uma sessão segura") porque `LAN_HOSTS` foi passado só ao serviço `frontend`, e o Vite mandou editar o `vite.config.js`. O mecanismo existia, mas dependia de repetir variáveis em todo comando.

## Requisitos

### Parte A — entregue (Low Risk, aprovado antes da implementação; commit `3b7ce9f`)

- RA1. `.env.example` na raiz com nome do projeto, portas e `LAN_HOSTS` comentados; `/.env` fora do Git. Sem `.env`, `docker compose up` sem argumentos se comporta como antes.
- RA2. O `app` registra no log o `SANCTUM_STATEFUL_DOMAINS` efetivo e, com `LAN_HOSTS` vazio, uma dica de como abrir por nome de máquina.
- RA3. A página de host bloqueado do Vite mantém a mensagem original e aponta para `LAN_HOSTS`, sem alterar o `allowedHosts`.
- RA4. Os READMEs dizem que `LAN_HOSTS` vale para todos os serviços do mesmo `up`, explicam o `.env` da raiz, como agrupar contêineres por projeto e a regra de worktrees (vários worktrees na pasta indicada: worktree novo da `origin/develop` recém-baixada; um único: perguntar antes de continuar nele, atualizá-lo e criar ou trocar de branch).

### Parte B — a aprovar (Medium Risk; toca a proteção `allowedHosts` do servidor de desenvolvimento)

- RB1. No ambiente Docker de desenvolvimento, o Vite aceita qualquer nome de host (`server.allowedHosts: true`), sem listar cada máquina no repositório ou no `.env`.
- RB2. O comportamento fora do Docker não muda: continua valendo `VITE_ALLOWED_HOSTS`, e `*` só libera qualquer host com `VITE_DOCKER_DEV=1`, definido pelo compose.
- RB3. O login por cookie com um host qualquer exige o Sanctum aceitar esse host. O `EnsureFrontendRequestsAreStateful` compara com `Str::is`, que aceita `*` (lido em `backend/vendor`; ainda não exercitado): o contêiner de desenvolvimento pode incluir `*:<FRONTEND_PORT>` no `SANCTUM_STATEFUL_DOMAINS` quando a liberação estiver ativa. A validação precisa provar o login por OTP com um host fora de qualquer lista.
- RB4. A documentação avisa que a opção desativa a proteção contra DNS rebinding do Vite e que o Adminer do mesmo ambiente abre o SQLite sem senha: uso só em rede de confiança, com dados fictícios do seed.

## Decisões (checkpoint de 2026-12-20, gdev luvittor)

1. **Padrão.** No Docker de desenvolvimento qualquer host é aceito por padrão (`LAN_HOSTS` vazio ou `*`); uma lista em `LAN_HOSTS` restringe.
2. **Sanctum.** O curinga `*:<FRONTEND_PORT>` entra no `SANCTUM_STATEFUL_DOMAINS` só no contêiner de desenvolvimento, com a mesma regra da decisão 1.

### Parte C — incluída depois do checkpoint (só documentação e validação)

- RC1. `AGENTS.md` e `docs/development-workflow.md` trazem a mesma regra de worktrees do RA4, no lugar de "Para um único trabalho, use o checkout existente". Incluída por instrução direta do gdev luvittor em 2026-12-20; substitui a regra da spec 00024, que não é alterada.
- RC2. O log do `app` informa o Mailpit na `MAILPIT_PORT` do grupo.
- RC3. O teste do Xdebug em `scripts/docker/smoke.mjs` espera o anúncio do Xdebug ou o fim do comando, e não um prazo fixo de 3 s.

## Fora do escopo

Imagens de produção, CI e deploy, qualquer mudança de autenticação ou Sanctum em produção, os scripts SDD, o comportamento padrão de quem usa `localhost:5173`.

## Critérios de aceite

- A Parte A atende aos critérios da Issue: `docker compose config` com e sem `.env`; stack em porta alternativa com login por OTP configurado só pelo `.env`; log do `app` com a dica; `node scripts/sdd/test.mjs` verde.
- Parte B, conforme a decisão 1: um host qualquer abre o frontend sem constar em lista alguma; o login por OTP funciona nesse host dentro do limite decidido na decisão 2; nada muda fora do Docker nem em produção; a documentação traz o aviso do RB4.

## Aprovação

- Parte A: classificada e aprovada como Low Risk por um gdev (luvittor) nesta sessão, antes da implementação. Não cobre a Parte B.
- Reclassificação: o risco foi escalado para High pelo agente (regra "segurança" da Constitution) e reclassificado para Medium por decisão do gdev luvittor nesta sessão (2026-12-20), por ser só ambiente de desenvolvimento, com dados fictícios e sem caminho para produção.
- Checkpoint Medium aprovado pelo gdev luvittor em 2026-12-20, com a decisão 1 (qualquer host por padrão no Docker), registrado por `fast-track.mjs 170 checkpoint --human-approved`.
