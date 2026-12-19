# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/39 · Spec: [spec.md](spec.md)
Aprovação da spec: luvittor, 2026-12-19, nesta sessão ("Aprovada, seguir").

## Abordagem

Ambiente de desenvolvimento em contêineres, opcional, sem alterar código da aplicação. Frontend e backend na mesma spec, com um compose por pasta e um na raiz que os reúne.

**Backend (`backend/Dockerfile`, `backend/compose.yaml`, `backend/docker/entrypoint.sh`)**

- Imagem `php:8.3-cli`. As extensões que a imagem oficial não traz (`intl`, `pdo_mysql`, `zip`) são compiladas com `docker-php-ext-install`; o restante da lista de `docs/backend-hosting-requirements.md` já vem embutido. Xdebug via `pecl`, sempre carregado, com `start_with_request=trigger`, `client_host=host.docker.internal` e porta 9003; o compose mapeia `host.docker.internal` para o host também em Linux.
- Código por bind mount (`.:/app`): edições valem sem rebuild e `vendor/`, `.env` e `database/database.sqlite` ficam na pasta do projeto. O usuário do contêiner recebe o UID/GID do host (`HOST_UID`/`HOST_GID`, padrão 1000) para que esses arquivos não sejam do root.
- O entrypoint prepara o projeto só no serviço `app` (`APP_BOOTSTRAP=1`): cria o `.env` a partir do `.env.example` se faltar, roda `composer install` se `vendor/` faltar, gera a `APP_KEY`, cria o SQLite e roda `migrate --seed --force`.
- Escolha do banco: se o nome `mysql` resolve na rede do Compose (serviço do profile `mysql`), o entrypoint exporta `DB_CONNECTION=mysql` e as credenciais para o processo; senão usa SQLite. O `app` declara `depends_on: mysql` com `required: false`, então espera o MySQL ficar saudável só quando o profile está ativo. Alternativa descartada: uma variável `DB_CONNECTION` informada pelo usuário, porque o critério de aceite pede que `--profile mysql` baste.
- A API sobe com `php artisan serve --no-reload`. Sem essa opção, o `artisan serve` remove do servidor as variáveis de ambiente que também existem no `.env`, e o banco e o log definidos pelo contêiner se perderiam.
- E-mail: serviço `axllent/mailpit` (versão fixada) no compose, com a interface web na 8025 e o SMTP (1025) só na rede dos contêineres. O entrypoint detecta o serviço `mailpit` como faz com o `mysql` e exporta `MAIL_MAILER=smtp` para ele; sem o serviço, vale `MAIL_MAILER=log`, o padrão fora do Docker. Log também em stderr (`LOG_STACK=single,stderr`) para o fallback aparecer em `docker compose logs`. `MAIL_FROM_ADDRESS` tem padrão `dev@gaydevs.test` no compose, porque o `.env.example` o deixa vazio e o envio falha sem ele; o `.env` do usuário prevalece se preenchido.
- Os comandos `exec` não herdam as variáveis exportadas pelo entrypoint, então a suíte de testes continua usando seu SQLite em memória (`phpunit.xml`) e nunca toca o banco de desenvolvimento.
- Serviço `mysql:8.4` (profile `mysql`) com senha de root aleatória, usuário e banco de desenvolvimento descartáveis, volume nomeado e porta só em `127.0.0.1` (`MYSQL_PORT`, padrão 3306). Serviço `scheduler` (profile `scheduler`) roda `schedule:work` depois que `app` fica saudável.
- Healthcheck do `app` consulta `/ping` com o próprio PHP, sem instalar `curl`.

**Cookie da candidatura (`backend/config/applications.php`, `ApplicantSessions`, `ApplicationAvailability`, `.env.example`, `docs/applications-operations.md`)**

- `applications.session.secure`, lida de `APPLICATION_COOKIE_SECURE` (padrão `true`, valores inválidos voltam a `true`), alimenta o atributo `Secure` em `ApplicantSessions::cookie()`; `HttpOnly` e `SameSite=Lax` não mudam.
- `ApplicationAvailability::ensure()` já torna o cadastro indisponível em produção quando `test_mode` está ligado; a mesma regra passa a valer para `secure=false`, então produção não perde o `Secure` por descuido. Fora de produção, `false` é aceito.
- O entrypoint do contêiner define `APPLICATION_COOKIE_SECURE=false` só para o servidor, salvo valor no `.env`. Alternativa descartada: decidir pelo esquema da requisição (`isSecure()`), que depende de proxy confiável e é mais frágil para um cookie de autenticação.
- Testes Pest: padrão `Secure`, override mantendo `HttpOnly`/`SameSite` e a sessão funcionando, bloqueio em produção e liberação fora dela.

**Variáveis de desenvolvimento só para o servidor**: `APP_ENV=local`, e-mail (`MAIL_MAILER`, `MAIL_FROM_ADDRESS`), `LOG_STACK`, `WHATSAPP_SUPPORT` e `APPLICATION_COOKIE_SECURE` são exportadas pelo entrypoint (com `dotenv_default`, que respeita o `.env`) e não pelo `environment` do Compose, porque este vaza para `docker compose exec` e a suíte rodava com `APP_ENV=local` (CSRF ativo, 36 falhas com 419). O que ficou no Compose são só valores de infraestrutura (`LAN_HOSTS`, `FRONTEND_PORT`, `SQLITE_DATABASE`, `XDEBUG_CONFIG`, credenciais do MySQL).

**Grupos paralelos**: cada checkout é um projeto Compose (nome da pasta) com rede e volumes próprios, e as portas são variáveis (`API_PORT`, `FRONTEND_PORT`, `MAILPIT_PORT`, `MYSQL_PORT`, `XDEBUG_PORT`). `FRONTEND_PORT` também entra no `SANCTUM_STATEFUL_DOMAINS` dos hosts de `LAN_HOSTS`, e `XDEBUG_CONFIG=client_port=...` muda a porta do Xdebug. O SQLite fica no bind mount do checkout; um segundo grupo no mesmo checkout usa `SQLITE_DATABASE`.

**Administrador e interface do banco**: `DevelopmentUserSeeder` ganha `admin.gdev@admin.test` com `member_type=admin` (o teste do seeder passa a esperar 11 usuários); o serviço `adminer` (imagem `adminer:5`, mesma UID do host para gravar no SQLite, plugin local `docker/adminer/sqlite-sem-senha.php` que só dispensa a senha no driver SQLite) fica na porta `ADMINER_PORT`. Alternativas descartadas: `sqlite-web` (só SQLite, imagem antiga) e phpMyAdmin (só MySQL).

**Adminer na rede (decisão de luvittor, 2026-12-19)**: o Adminer publica em todas as interfaces e abre o SQLite sem senha, para acesso pelo IP da máquina de desenvolvimento. A revisão automática sugeriu `127.0.0.1` por padrão; luvittor decidiu manter na rede ("o adminer pode ficar na rede sem problemas"), ciente de que qualquer pessoa na mesma rede pode ler e editar os dados de desenvolvimento. O README avisa para usar só em rede de confiança.

**Frontend (`frontend/Dockerfile`, `frontend/compose.yaml`, `frontend/docker/entrypoint.sh`, `frontend/vite.config.ts`)**

- Imagem `node:24.15.0-bookworm-slim`, igual ao `.nvmrc`. O usuário `node` assume o UID/GID do host. `node_modules` fica em volume nomeado, isolado do host, e o entrypoint roda `npm ci` quando o hash do `package-lock.json` muda.
- O proxy do Vite lê `VITE_API_PROXY_TARGET`, com `http://localhost:8000` como padrão; dentro do Compose o valor é `http://app:8000`. É a única mudança em arquivo existente da aplicação, e não altera o uso fora do Docker.
- Porta 5173 em todas as interfaces, como o Vite local, para testes pelo celular na LAN. O Vite recusa Hosts que não sejam localhost ou IP; `VITE_ALLOWED_HOSTS` (alimentada por `LAN_HOSTS` no compose) vira `server.allowedHosts` para permitir nomes de máquina.

**Compose na raiz (`compose.yaml`)**: somente `include` dos dois arquivos; os dois serviços ficam no mesmo projeto e na mesma rede, então `app` é resolvível pelo frontend. O frontend não declara `depends_on: app`, porque o arquivo da raiz não pode alterar serviços incluídos; o Vite sobe sem a API e o proxy só falha se a página for aberta antes dela.

**Alternativas descartadas**: um único contêiner para API e frontend (stacks diferentes e perde o hot reload separado); imagem espelhando a DreamHost com Apache (não reproduz o ambiente de desenvolvimento do Vite e fica para uma issue própria); contêiner das ferramentas SDD (decisão de manter Node, `gh` e `pwsh` no host).

**IDE**: `.vscode/launch.json` ganha o perfil "Listen for Xdebug (Docker)" com `pathMappings` de `/app` para `backend/`; o perfil existente permanece.

## Impactos e dependências

- Sem mudança de API, dados, migrations, segurança de produção, CI ou deploy. O ambiente é só de desenvolvimento e não é publicado.
- Requer Docker com Compose 2.20 ou superior (`include` e `depends_on.required`). O README deve dizer isso.
- Segurança local: o frontend (5173) e a API (8000) ficam em todas as interfaces, por HTTP, como já ocorre com o Vite local e a API que ele expõe pelo proxy; só o MySQL fica em `127.0.0.1`. Para cookies de sessão por HTTP em outro host, o entrypoint acrescenta cada host de `LAN_HOSTS`, com e sem `:5173`, ao `SANCTUM_STATEFUL_DOMAINS`. Credenciais do MySQL são descartáveis e sobrescrevíveis por variável; nenhum segredo real entra no Git.
- Arquivos novos: `backend/{Dockerfile,compose.yaml,.dockerignore,docker/entrypoint.sh}`, `frontend/{Dockerfile,compose.yaml,.dockerignore,docker/entrypoint.sh}` e `compose.yaml`. Alterados: `.vscode/launch.json`, `frontend/vite.config.ts` e os READMEs da raiz, do `backend/` e do `frontend/`.
- O contêiner do frontend deixa um `frontend/node_modules/` vazio, de dono root, no host (ponto de montagem do volume); ele já é ignorado pelo Git e isso é documentado.

## Validação

Já executada com os compose reais (Docker 26.1.5, Compose 2.26.1), sem a suíte automatizada, já que nenhum código da aplicação mudou:

- REQ-001/002/003/010: imagem construída; `php -m` lista as extensões exigidas; `docker compose up` sobe a API, `/ping` responde `pong`, migrations e seed rodam em SQLite; com `--profile mysql` o `app` informa MySQL e o banco tem 23 migrations e 10 usuários; arquivos criados pertencem ao usuário do host.
- REQ-005: `POST /auth/otp` com cookie CSRF do Sanctum retorna 202 e o e-mail com o código aparece no Mailpit (`/api/v1/messages` e a interface em `:8025`).
- REQ-006: um listener TCP na 9003 do host recebe a conexão do Xdebug com `XDEBUG_TRIGGER=1`.
- REQ-007/009: `docker compose up` na raiz; `/gaydevs/api/ping` e `/gaydevs/api/sanctum/csrf-cookie` passam pelo proxy do Vite, `/gaydevs/platform/` responde 200; `typecheck` e lint do `vite.config.ts` passam no contêiner. O `npm test` do frontend apresentou timeouts nesta máquina de 4 CPUs, com e sem a mudança, então não é regressão.

Ainda a validar antes do PR: REQ-004 (profile `scheduler`) e REQ-008 (`docker compose up` isolado em `frontend/`), que foram escritos e passam em `docker compose config`, mas não executados; além do perfil do VS Code ("Listen for Xdebug (Docker)") conectando de fato ao IDE, que só o gdev consegue conferir.

- REQ-013: testes Pest no contêiner (`ApplicationAuthTest` e `ApplicationPlatformTest`, 55 testes) cobrindo o padrão, o override e a produção; lint (`composer lint`); verificação manual da candidatura completa por IP/hostname em HTTP, a cargo do gdev.
- REQ-014: smoke test `scripts/docker/smoke.mjs`, com projeto e portas próprios e SQLite isolado, rodando ao lado de um ambiente em uso.
- REQ-015: `docker compose exec app php artisan test` nos arquivos de candidatura e a suíte completa do backend.

## Constitution check

- Uma feature, uma spec, cobrindo frontend e backend: atende.
- Escopo dentro do aprovado na spec e na issue atualizada; sem decisão técnica na spec.
- Sem blockers nativos na #39. O fluxo normal (sem fast-track) foi escolhido para não presumir classificação de risco.
- Gates humanos: spec aprovada em 2026-12-19; plan, revisão de PR e release permanecem humanos.
- Registro de desvio: a implementação foi prototipada antes da spec e do plan, localmente e sem commit. Ela só foi para commit depois da aprovação deste plan; as tasks registram o que resta (validações pendentes, commit e PR).

## Aprovação humana

Alterações de 2026-12-19 aprovadas por luvittor ("Aprovado, push"): cookie `Secure` configurável (risco High), grupos paralelos e testes no contêiner (REQ-013 a REQ-015).

Alterações posteriores (acesso pela rede, `LAN_HOSTS`, API fora do loopback e Mailpit como e-mail padrão no contêiner) solicitadas e aprovadas por luvittor em 2026-12-19, nesta sessão ("Aprovado, push"), junto com o texto alterado da spec.

Aprovado por luvittor em 2026-12-19, nesta sessão (resposta "Aprovado, seguir" à revisão do plan). Libera tasks, validação e PR; não substitui a revisão de outro gdev nem o merge.
