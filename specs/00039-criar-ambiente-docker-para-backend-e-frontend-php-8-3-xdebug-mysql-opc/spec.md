# 00039 — Criar ambiente Docker para backend e frontend (PHP 8.3, Xdebug, MySQL opcional e Node 24)

Issue: https://github.com/gaydevs/gaydevs-platform/issues/39
Estado: aprovada por luvittor em 2026-12-19; alterações de escopo anteriores (acesso pela rede, REQ-012, e Mailpit no REQ-005) aprovadas por luvittor em 2026-12-19; cookie da candidatura, grupos paralelos e testes no contêiner (REQ-013 a REQ-015), administrador de desenvolvimento e interface do banco (REQ-016 e REQ-017), página de endereços (REQ-018) e smoke test (REQ-019) aprovados por luvittor em 2026-12-19.

## Problema e objetivo

Rodar a plataforma localmente exige PHP 8.3 com um conjunto específico de extensões, Composer, Node 24.15.0 e, para testar contra o banco de produção, MySQL 8.4. Cada gdev instala e configura isso à mão, e a paridade com a produção depende da máquina. O objetivo é oferecer, como alternativa opcional à instalação local, um ambiente de desenvolvimento em contêineres que suba a API e o frontend com um comando, sem PHP, Composer ou Node no host, e com as mesmas versões e extensões da produção.

## Escopo e comportamento

- **Backend em contêiner:** PHP 8.3 com todas as extensões de `docs/backend-hosting-requirements.md`, Composer e Xdebug sempre carregado, mas só ativo sob `XDEBUG_TRIGGER`, conectando ao IDE do host na porta 9003. A API fica em `localhost:8000`.
- **Banco:** SQLite por padrão, como no desenvolvimento local. O MySQL 8.4 é opcional por profile; quando presente, a API o usa, aplica as migrations e o seed nele e preserva os dados entre execuções.
- **Scheduler opcional:** um profile executa o scheduler do Laravel, equivalente ao cron de um minuto da produção.
- **E-mail e OTP:** no contêiner, o padrão é uma caixa de entrada de desenvolvimento (Mailpit) que recebe os e-mails do app e os mostra numa página web, onde se lê o código OTP, inclusive de outros aparelhos da rede. Fora do contêiner o padrão continua `log`, e o contêiner volta para `log` se a caixa de entrada não estiver no ar. O ambiente deve funcionar sem o desenvolvedor configurar `MAIL_FROM_ADDRESS`.
- **Frontend em contêiner:** Node na versão do `.nvmrc`, servidor de desenvolvimento do Vite em `localhost:5173`, com recarga a quente. O destino do proxy da API passa a ser configurável por `VITE_API_PROXY_TARGET`; o padrão `http://localhost:8000` preserva o uso fora do Docker.
- **Pontos de entrada:** `backend/` e `frontend/` têm, cada um, seu compose, e um compose na raiz apenas os reúne para subir API e frontend juntos.
- **Acesso pela rede:** as portas da API e do frontend ficam acessíveis na rede local por HTTP, sem TLS, como já ocorre com o Vite local. Abrir o frontend por nome de máquina (além de IP) é possível informando esse nome em `LAN_HOSTS`, que também habilita o login por cookie (Sanctum) para esse host.
- **Candidatura por HTTP:** o cookie `gdev_applicant` é `Secure` fixo e o navegador o descarta em HTTP fora de `localhost`, o que derruba a candidatura acessada por IP ou nome de máquina na LAN. O atributo passa a ser configurável (`APPLICATION_COOKIE_SECURE`, padrão `true`); o contêiner de desenvolvimento o desliga, e produção com o atributo desligado deixa o cadastro indisponível. Mudança de código sensível à segurança; risco classificado como High, por isso a issue segue o fluxo normal.
- **Grupos paralelos:** cada checkout (worktree) é um projeto Compose isolado e suas portas são configuráveis (API, frontend, Mailpit, MySQL e Xdebug), para desenvolver várias issues ao mesmo tempo no mesmo computador, inclusive por agentes.
- **Testes no contêiner:** `docker compose exec app composer test` roda a suíte como fora do Docker: as variáveis de desenvolvimento do servidor não vazam para comandos `exec`.
- **Código no host:** o código-fonte é compartilhado com o contêiner, de modo que edições valem sem rebuild e os arquivos criados pertencem ao usuário do host. `vendor/`, `.env` e o banco SQLite ficam na pasta do projeto.
- **IDE:** o VS Code ganha um perfil de depuração com mapeamento de caminhos do contêiner, sem alterar o perfil existente para PHP local.
- **Documentação:** READMEs da raiz, do `backend/` e do `frontend/` explicam como escolher entre Docker e instalação local.

Fora do escopo: Dev Container/Codespaces, imagens ou contêineres de produção, contêiner para as ferramentas do fluxo SDD (Node, `gh` e `pwsh` ficam no host) e mudanças no CI ou no deploy. Exceção ao "sem mudança de comportamento da aplicação": o atributo `Secure` do cookie da candidatura passa a ser configurável (REQ-013), com o padrão e a produção inalterados.

## Requisitos verificáveis

- REQ-001: `docker compose up` em `backend/` sobe a API em `localhost:8000` sem PHP instalado no host; `GET /ping` responde `pong`.
- REQ-002: O contêiner do backend tem as extensões exigidas por `docs/backend-hosting-requirements.md` e PHP 8.3.
- REQ-003: Com o profile `mysql`, as migrations e o seed rodam no MySQL 8.4; sem ele, usam SQLite.
- REQ-004: Com o profile `scheduler`, o scheduler do Laravel fica em execução.
- REQ-005: Um pedido de OTP via `POST /auth/otp` retorna sucesso e o e-mail com o código aparece na interface web do Mailpit (`http://localhost:8025`), sem configuração prévia do remetente; sem o Mailpit, o código aparece no log do contêiner.
- REQ-006: Com o IDE escutando na porta 9003 e `XDEBUG_TRIGGER` presente, o Xdebug do contêiner conecta ao IDE; sem o gatilho, não conecta.
- REQ-007: `docker compose up` na raiz sobe API e frontend, e `GET http://localhost:5173/gaydevs/api/ping` responde `pong` pelo proxy do Vite.
- REQ-008: `docker compose up` em `frontend/`, com `VITE_API_PROXY_TARGET` apontando para uma API alcançável, serve `http://localhost:5173/gaydevs/platform/`.
- REQ-009: Sem `VITE_API_PROXY_TARGET`, `npm run dev` fora do Docker continua usando `http://localhost:8000`.
- REQ-010: Arquivos criados pelos contêineres na pasta do projeto pertencem ao usuário do host (UID/GID configurável).
- REQ-011: Nenhum segredo real é versionado; credenciais do MySQL de desenvolvimento são descartáveis e a porta do MySQL fica restrita ao loopback.
- REQ-013: O cookie `gdev_applicant` é `Secure` por padrão; `APPLICATION_COOKIE_SECURE=false` remove só o `Secure` (mantendo `HttpOnly` e `SameSite=Lax`) e a sessão do candidato continua funcionando; com o atributo desligado em produção, `GET /applications/config` devolve `enabled: false`. No contêiner de desenvolvimento a candidatura completa (iniciar, OTP, verificar e continuar) funciona por IP ou nome de máquina em HTTP.
- REQ-016: O seed de desenvolvimento cria um administrador (`admin.gdev@admin.test`, ativo, `member_type=admin`), de forma idempotente, que revisa candidaturas; nunca em produção.
- REQ-017: O compose do backend sobe uma interface web do banco (Adminer, `ADMINER_PORT`, padrão 8080) que abre o SQLite local sem senha e o MySQL do profile com as credenciais descartáveis, sem alterar o app.
- REQ-018: Uma página estática (nginx, `LINKS_PORT`, padrão 8088) lista os endereços do grupo (ping da API, home do frontend, Mailpit e banco) com as portas configuradas e o host de acesso, sem alterar o app.
- REQ-019: `node scripts/docker/smoke.mjs` sobe um projeto Compose próprio, em portas e SQLite isolados, e verifica API, proxy, Vite, PHP e extensões, OTP via Mailpit, Adminer, página de endereços, Xdebug e posse dos arquivos (`--mysql` inclui o MySQL). Não roda no CI.
- REQ-014: Dois checkouts diferentes sobem em paralelo, no mesmo computador, com portas distintas (`API_PORT`, `FRONTEND_PORT`, `MAILPIT_PORT`, `MYSQL_PORT`, `XDEBUG_PORT`) e sem interferir um no outro, incluindo o banco SQLite; `SQLITE_DATABASE` isola o banco de um segundo grupo no mesmo checkout.
- REQ-015: `docker compose exec app composer test` passa dentro do contêiner, com `APP_ENV=testing` e sem herdar as variáveis do servidor de desenvolvimento.
- REQ-012: Outro aparelho da rede abre `http://<ip>:5173/gaydevs/platform/` e a API em `http://<ip>:8000/ping` por HTTP; com `LAN_HOSTS` informando um nome de máquina, o frontend também abre por esse nome e o pedido de OTP por esse host é aceito.

## Critérios de aceite

- Dado um host só com Docker e Compose, quando `docker compose up` é executado em `backend/`, então a API responde em `localhost:8000` e o banco SQLite já contém as migrations e os usuários de desenvolvimento.
- Dado o profile `mysql`, quando o ambiente sobe, então o MySQL 8.4 fica saudável e as migrations rodam nele.
- Dado um pedido de OTP, quando a página do Mailpit é aberta, então o e-mail com o código aparece.
- Dado o IDE escutando na 9003 e uma requisição com `XDEBUG_TRIGGER`, quando ela chega à API, então o Xdebug conecta.
- Dado `docker compose up` na raiz, quando o navegador abre `http://localhost:5173/gaydevs/platform/`, então a página carrega e as chamadas a `/gaydevs/api` chegam à API.
- Dado um host com Node e PHP instalados, quando se usa o fluxo local descrito nos READMEs, então nada mudou em relação ao comportamento anterior.

## Dependências e questões abertas

- Depende do esqueleto do Laravel da #29, já presente em `develop`. Sem blockers nativos.
- O frontend isolado só funciona se a API for alcançável pelo contêiner; a API em contêiner publica a porta apenas no loopback do host. O caminho recomendado é o compose da raiz. Decidir se isso basta ou se a API deve ser publicada em outra interface.
- O container do frontend e o compose da raiz ampliam o texto original da #39, que citava só o backend; a issue foi atualizada para refletir isso. Se preferirem, esses itens podem sair para uma issue própria.
- A implementação foi prototipada antes desta spec, só no checkout local e sem commit, para validar a abordagem. Ela só avança para commit e PR depois da aprovação da spec e do plan.

## Aprovação humana

Alteração de escopo solicitada por luvittor em 2026-12-19, nesta sessão ("eles têm que ser acessíveis pela rede sem https"): acrescenta o acesso pela rede, `LAN_HOSTS` e o REQ-012, e retira a restrição da API ao loopback. Também por luvittor em 2026-12-19 ("no container o mailpit é padrão, fora dele o padrão é log"): o OTP passa a ser lido no Mailpit dentro do contêiner. Texto alterado aprovado por luvittor em 2026-12-19, nesta sessão ("Aprovado, push").

Solicitado por luvittor em 2026-12-19 ("Fazer na #39", "deve ser possível rodar em grupos paralelos", "os agentes vão usar esses contêineres"): REQ-013 (cookie `Secure` configurável, mudança de segurança), REQ-014 (grupos paralelos) e REQ-015 (testes no contêiner). Texto aprovado por luvittor em 2026-12-19, nesta sessão ("Aprovado, push"), incluindo REQ-016 a REQ-019.

Aprovada por luvittor em 2026-12-19, nesta sessão de trabalho (resposta "Aprovada, seguir" à revisão da spec). Libera a elaboração do plan; não substitui a aprovação do plan nem os gates de revisão e PR.
