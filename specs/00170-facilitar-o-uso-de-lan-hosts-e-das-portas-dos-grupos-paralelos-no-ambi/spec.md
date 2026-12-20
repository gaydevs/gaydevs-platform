# 00170 — Facilitar o uso de LAN_HOSTS e das portas dos grupos paralelos no ambiente Docker

Issue: https://github.com/gaydevs/gaydevs-platform/issues/170
Estado: High Risk; fast-track interrompido e SDD normal obrigatório. Spec aguardando aprovação humana.
Fast-track risk: High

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

### Parte B — a aprovar (High Risk: segurança do servidor de desenvolvimento)

- RB1. No ambiente Docker de desenvolvimento, o Vite aceita qualquer nome de host (`server.allowedHosts: true`), sem listar cada máquina no repositório ou no `.env`.
- RB2. O comportamento fora do Docker (`npm run dev` local) não muda: continua valendo `VITE_ALLOWED_HOSTS`.
- RB3. O login por cookie com um host qualquer exige o Sanctum aceitar esse host. A spec exige que o plano verifique se `SANCTUM_STATEFUL_DOMAINS` aceita um padrão equivalente (hoje a lista é exata, e o host precisa constar); sem isso, liberar o Vite só troca o erro do Vite pelo de sessão, e o log do RA2 continua sendo a orientação.
- RB4. A documentação avisa que a opção desativa a proteção contra DNS rebinding do Vite e que o Adminer do mesmo ambiente abre o SQLite sem senha: uso só em rede de confiança, com dados fictícios do seed.

## Decisões em aberto (para o gdev)

1. **Padrão ou opt-in.** Preferência do solicitante: aceitar qualquer host por padrão no Docker de desenvolvimento, por ser uma máquina com dados fictícios. Alternativa: opt-in explícito (ex.: `LAN_HOSTS=*`), que preserva o comportamento atual sem a opção.
2. **Sanctum.** Aceitar curinga no `SANCTUM_STATEFUL_DOMAINS` só no contêiner de desenvolvimento, ou manter a lista exata e depender de `LAN_HOSTS` para o login.

## Fora do escopo

Imagens de produção, CI e deploy, qualquer mudança de autenticação ou Sanctum em produção, `AGENTS.md` e os scripts SDD, o comportamento padrão de quem usa `localhost:5173`.

## Critérios de aceite

- A Parte A atende aos critérios da Issue: `docker compose config` com e sem `.env`; stack em porta alternativa com login por OTP configurado só pelo `.env`; log do `app` com a dica; `node scripts/sdd/test.mjs` verde.
- Parte B, conforme a decisão 1: um host qualquer abre o frontend sem constar em lista alguma; o login por OTP funciona nesse host dentro do limite decidido na decisão 2; nada muda fora do Docker nem em produção; a documentação traz o aviso do RB4.

## Aprovação

- Parte A: classificada e aprovada como Low Risk por um gdev (luvittor) nesta sessão, antes da implementação. Não cobre a Parte B.
- Parte B e este documento: aprovação de um gdev pendente. Nenhuma implementação da Parte B começa antes dela; depois, plan e tasks.
