# Backend da plataforma gaydevs

API Laravel da plataforma gaydevs.

## Requisitos

- PHP 8.3.30 NTS x64;
- Composer 2;
- extensões `curl`, `fileinfo`, `mbstring`, `openssl`, `pdo_mysql`,
  `pdo_sqlite` e `zip`.

No Windows, a instalação recomendada fica em `C:\PHP\8.3.30\nts\x64`, com
`C:\PHP\current` como junção para a versão ativa e no `PATH`. Confirme com:

```powershell
php -v
php -m
composer check-platform-reqs
```

Em Linux, use um pacote `php8.3` compatível com a distribuição. No macOS, use
o PHP 8.3 do Homebrew. O `composer.lock` é resolvido com
`config.platform.php=8.3.30`, a mesma versão da produção.

Sem PHP instalado, ou para não configurar a máquina, use o
[ambiente Docker](#desenvolvimento-com-docker): só o Docker é necessário.

## Desenvolvimento local

```powershell
Copy-Item .env.example .env
php artisan key:generate
php artisan migrate:fresh --seed
php artisan serve
```

O ambiente local usa SQLite e `MAIL_MAILER=log`; e-mails aparecem em
`storage/logs/laravel.log`. A API fica em `http://localhost:8000`. O frontend
encaminha `/gaydevs/api` para esse endereço durante `npm run dev`.

O fluxo de OTP possui limites globais configuráveis além dos limites por usuário
e por IP: `RATE_LIMIT_GLOBAL_OTP_MAX_ATTEMPTS` controla quantos OTPs podem ser
gerados na janela `RATE_LIMIT_GLOBAL_OTP_DECAY_SECONDS`, e
`RATE_LIMIT_GLOBAL_EMAIL_MAX_ATTEMPTS` controla quantos envios de e-mail são
autorizados na janela `RATE_LIMIT_GLOBAL_EMAIL_DECAY_SECONDS`. Os parâmetros
`RATE_LIMIT_GLOBAL_EMAIL_DAILY_MAX_ATTEMPTS` e
`RATE_LIMIT_GLOBAL_EMAIL_DAILY_DECAY_SECONDS` controlam o segundo contador. O
de e-mail é 150 por hora e 250 em uma janela de 24 horas. O cache precisa ser
compartilhado entre as instâncias do backend; não use um cache local por
processo em produção.

Em produção, o transporte SMTP usa a Brevo com TLS na porta 587. O limite da
aplicação é deliberadamente menor que a cota Free de 300 envios diários da
Brevo e não depende da fila de retry do provedor.
Os módulos que precisarem enviar mensagens devem usar o serviço central
`App\Services\EmailSender`; ele reserva a cota, lança
`EmailRateLimitExceededException` quando o envio é bloqueado e registra o evento
no log operacional.

O Vite escuta na LAN por padrão. Para testar pelo celular, inicie o frontend
com `npm run dev` e abra a URL `Network` exibida pelo Vite, por exemplo
`http://192.168.15.90:5173/gaydevs/platform/`. Acrescente esse host ao
`SANCTUM_STATEFUL_DOMAINS` do `.env` do backend e limpe a configuração:

```env
SANCTUM_STATEFUL_DOMAINS=localhost:5173,127.0.0.1:5173,localhost,127.0.0.1,192.168.15.90:5173,192.168.15.90
```

```powershell
php artisan config:clear
```

Substitua `192.168.15.90` pelo IPv4 do computador na rede atual. No Windows,
consulte-o com `ipconfig`. O backend pode continuar em `127.0.0.1:8000`, pois
o celular acessa a API pelo proxy do Vite.

### Recriar o ambiente local do zero

Um único comando apaga o banco local e o recria completo, com migrations e dados
fictícios de desenvolvimento:

```powershell
php artisan migrate:fresh --seed
```

Não há nada a configurar: os admins são fictícios e fixos no repositório. Nunca coloque
e-mails, nomes ou telefones reais no repositório.

O que o seed cria, nesta ordem (todas as tabelas ficam com dados):

- **Admins** fictícios fixos: `admin.gdev@admin.test` ("Admin Gdev", o mais fácil de achar: digite
  "admin" na tela de login), `marcelo.admin@diretoria.test`, `ricardo.admin@gestao.test` e
  `sergio.admin@comunidade.test` (este inativo).
- **Membros de teste** em domínios `.test` distintos (ativos e inativos), todos com nomes
  masculinos fictícios, e os membros que nascem das candidaturas aprovadas.
- **Candidaturas de demonstração** (`demo.*@example.test`) em todos os estados e em todas as
  abas da área administrativa, com aceites nas versões atuais dos textos (um cenário traz de
  propósito uma versão antiga do aviso de privacidade). As decisões (aprovar e recusar) são
  feitas pelo serviço do sistema, que cria os membros.
- **Uso do sistema**: cada membro e admin ativo entra com o código OTP (pelas rotas reais, com
  o código lido do e-mail do mailer `log`), alguns entram de outro aparelho ou erram o código,
  há visitas sem login e preferências. Isso gera visitantes, visitas, requisições, códigos,
  tentativas e sessões, datados nos últimos dois meses. Também há um job, um lote e um job
  falho na fila, uma trava de cache, um token e o estado do SMTP, criados pelas APIs do
  framework.
- **Enquetes fictícias**: oito (escolha única ou múltipla, opções fixas ou abertas a
  sugestões, abertas e encerradas) criadas, votadas, encerradas e moderadas pelas rotas reais,
  com votos trocados, retirados e refeitos, opções sugeridas, retiradas e ocultadas, mais uma
  antiga encerrada com votos sem membro, como os dados legados.

Os seeds só rodam com `APP_ENV=local` e recusam qualquer outro ambiente. Também exigem
`DEVELOPMENT_SEED_ENABLED=true` (já é o padrão do `.env.example`) no comando padrão e no
`DevelopmentUserSeeder`; `ApplicantDemoSeeder`, `DevelopmentActivitySeeder` e
`DevelopmentPollSeeder`, chamados direto com `--class`, não verificam essa chave e também substituem dados. Podem ser repetidos com
`php artisan db:seed`, sem duplicar dados: o tráfego do seed, as candidaturas de demonstração e
as enquetes desse seed são recriados, e o restante é atualizado por e-mail. O deploy nunca
executa seeders. Como tudo passa pelas rotas do sistema, o seed leva cerca de um minuto
(menos sem Xdebug).

Os logins do seed contam o rate limit em memória, só no processo do seed: repetir o seed (ou
reiniciar o `app` no Docker) depois de vários logins não falha com 429, e os contadores das
requisições reais não são consumidos nem zerados. Os códigos desses logins ficam na memória: o
seed não manda e-mail pelo `MAIL_MAILER` configurado, nem para o Mailpit.

O `.env.example` já traz tudo o que o OTP e a candidatura exigem, com valores fictícios:
`MAIL_FROM_ADDRESS` (remetente `no-reply@gaydevs.test`), `WHATSAPP_SUPPORT` (número da
faixa 555-01xx, reservada para ficção) e as chaves de teste do Turnstile
(`TURNSTILE_TEST_MODE=true`). Sem um remetente ou número válido, o pedido de OTP falha com
erro interno e a candidatura aparece como "Cadastro temporariamente indisponível".

O seed foi pensado para um banco local descartável, e `migrate:fresh --seed` é o caminho
recomendado. Rodar `db:seed` por cima de dados criados à mão tem limites conhecidos: uma enquete
manual com a mesma pergunta de uma enquete do seed é substituída; o código OTP pendente de uma
conta ativa pode ser invalidado, porque o seed também pede códigos para entrar; e, com
`MAIL_MAILER=smtp`, o seed registra um envio SMTP que não aconteceu, o que pode atrasar o
`smtp:keepalive`. Mantenha `MAIL_MAILER=log` ao semear.

Para entrar como admin: abra o frontend, peça o código com um dos e-mails de admin acima e
leia o OTP no log (veja "Consultar o OTP em desenvolvimento"). Com `MAIL_MAILER=log` qualquer
endereço serve, pois nenhum e-mail sai de verdade.

Para usar um MySQL local no backend, configure `DB_CONNECTION=mysql`, `DB_HOST`,
`DB_PORT`, `DB_DATABASE`, `DB_USERNAME` e `DB_PASSWORD` no ambiente local antes do
comando. `migrate:fresh` apaga todas as tabelas do banco selecionado: confira o
`DB_DATABASE` antes de rodar. Os usuários gerados ficam na tabela `users`.

### Testar com MySQL sem apagar o banco de desenvolvimento

Os testes usam `RefreshDatabase`, que pode recriar todas as tabelas do banco
selecionado. Por isso, nunca execute a suíte apontando para o banco usado pelo
backend em desenvolvimento. Crie um arquivo local ignorado, por exemplo
`backend/.env.mysql.testing`, copiando as credenciais do ambiente local e
alterando apenas `APP_ENV=mysql-testing` e `DB_DATABASE=gaydevs_test`. Crie
`gaydevs_test` uma vez no servidor MySQL e rode:

```powershell
php artisan test --env=mysql.testing
```

O comando acima pode limpar e recriar somente `gaydevs_test`; os dados do banco
de desenvolvimento permanecem isolados. Não use `--env=mysql` para a suíte.

### Consultar o OTP em desenvolvimento

O seed só deixa o histórico de códigos antigos, já usados; nenhum vale para um
novo login. Depois de selecionar um usuário no frontend e solicitar um código, o desenvolvimento usa `MAIL_MAILER=log`; o código aparece em
`backend/storage/logs/laravel.log` (no [Docker](#desenvolvimento-com-docker), o padrão
é o Mailpit em `http://localhost:8025`):

```powershell
Get-Content .\storage\logs\laravel.log -Wait
```

O `.env` não é versionado. O `.env.example` traz um `MAIL_FROM_ADDRESS` fictício; para um
teste SMTP real, troque-o localmente e nunca grave o endereço real em código ou documentação
versionada.

### Teste SMTP controlado

Para testar a entrega real localmente, mantenha as credenciais apenas no
`backend/.env` ignorado:

```env
MAIL_MAILER=smtp
MAIL_SCHEME=tls
MAIL_HOST=smtp-relay.brevo.com
MAIL_PORT=587
MAIL_USERNAME=<SMTP_LOGIN>
MAIL_PASSWORD=<SMTP_KEY>
MAIL_FROM_ADDRESS=<VERIFIED_SENDER>
MAIL_FROM_NAME="gdevs"
```

Depois execute `php artisan config:clear`, inicie o backend e o frontend e
solicite um OTP para um destinatário controlado. Confirme o recebimento e o
remetente. Ao terminar, restaure `MAIL_MAILER=log` e execute novamente
`php artisan config:clear`. A suíte automatizada não usa esse ambiente SMTP:
os testes usam `Mail::fake()` ou um transporte não externo.

### Teste manual inicial

Depois de iniciar o backend com `php artisan serve` e o frontend com
`npm run dev`, o gdev pode validar:

- frontend: `http://127.0.0.1:5173/gaydevs/platform/`;
- API pelo proxy do Vite: `http://127.0.0.1:5173/gaydevs/api/ping`;
- API Laravel diretamente: `http://127.0.0.1:8000/ping`.

Os dois endereços de ping devem responder `pong`. O proxy existe apenas no
servidor de desenvolvimento do Vite; no build de produção o navegador acessa
`/gaydevs/api/` diretamente na mesma origem.

### Depurar PHP com Xdebug

O PHP local deve carregar o Xdebug e usar a porta `9003`. No Windows, confirme
a instalação efetiva com:

```powershell
php --ini
php -v
php -i | Select-String "xdebug.mode|xdebug.start_with_request|xdebug.client_host|xdebug.client_port"
```

Para o desenvolvimento, configure no `php.ini` usado pelo comando `php`
(`C:\PHP\current\php.ini`, quando essa junção estiver configurada):

```ini
xdebug.mode=debug
xdebug.start_with_request=yes
xdebug.client_host=127.0.0.1
xdebug.client_port=9003
```

Inicie no VS Code o perfil `Listen for Xdebug` e depois execute:

```powershell
php artisan serve --host=127.0.0.1 --port=8000
```

Com `xdebug.start_with_request=yes`, as chamadas feitas pelo navegador local
ou pelo celular na LAN podem atingir os breakpoints sem adicionar
`XDEBUG_TRIGGER` à URL. Essa opção inicia o Xdebug em toda requisição e deve
ficar restrita ao PHP de desenvolvimento; não use essa configuração em
produção.

### GeoIP local

País, cidade e ASN são opcionais e consultados sem chamadas externas. Para
ativá-los, baixe as bases MaxMind compatíveis e informe seus caminhos locais em
`GEOIP_CITY_DATABASE` e `GEOIP_ASN_DATABASE` no `.env`. Se uma base estiver
ausente ou não contiver o IP, esses campos permanecem vazios. Tipo e data de
construção das bases acompanham cada resolução. `geoip:update` verifica versões e atualiza/valida
as duas bases com `GEOIP_ACCOUNT_ID` e `GEOIP_LICENSE_KEY`; essas credenciais
ficam somente no `.env` externo e nunca no `.env.example` ou no Git.
`GEOIP_DOWNLOAD_TIMEOUT_SECONDS` controla o timeout da transferência.
`GEOIP_DOWNLOAD_RETRY_ATTEMPTS` e `GEOIP_DOWNLOAD_RETRY_SLEEP_MILLISECONDS`
controlam as tentativas para falhas transitórias (429, 5xx e conexão) e o
intervalo entre elas. O pacote `luvittor/geoip-updater` usa o lock
`.geoipupdate.lock` diretamente em `GEOIP_DATABASE_DIRECTORY`; o antigo
`GEOIP_UPDATE_LOCK_FILE` não é utilizado por ela. A configuração local e de produção
deve respeitar os [requisitos de hospedagem](../docs/backend-hosting-requirements.md).
Resoluções ficam em snapshots: o mesmo IP pode ter cidades diferentes em
momentos diferentes. O cache normal vale 24 horas e falhas são tentadas
novamente após 60 minutos. A atualização usa uma área temporária e prepara as duas bases antes da
instalação, sem registrar credenciais ou conteúdo baixado nos logs. A integração depende de `luvittor/geoip-updater:^0.1.0` pelo Packagist, com a versão resolvida fixada no `composer.lock`. Ela foi
validada na DreamHost para primeiro download, recriação de bases e status
`updated` → `current`; atualizações futuras requerem PR/deploy revisados.

`php artisan geoip:update` reprocessa os IPs não anonimizados somente quando
uma base City/ASN recebe status `updated` e ambas passam na validação. Quando
ambas estão `current`, encerra sem reprocessar. Para reprocessamento manual,
use `php artisan geoip:update --force-reprocess`; uma falha em qualquer base
continua interrompendo a execução, mesmo com a opção. O scheduler às 04:00
utiliza o modo normal, sem a opção de forçar.

Em caso de falha, `geoip:update` retorna exit code `1` e registra
`geoip.update_failed` no canal `operational`. Os campos `phase` (etapa no
Laravel: `initialization`, `update`, `metadata`) e `package_phase` (etapa da
biblioteca: `http`, `metadata`, `download`, `update`) são distintos. O log contém
ainda `category`, `edition`, `error_code`, `http_status`, `attempts` e
`exception_class`, quando disponíveis. Campos desconhecidos são substituídos
por `unknown`/`null`: não se interpretam mensagens de exceção nem são gravados
caminhos, headers, credenciais ou corpos de resposta. Os erros genéricos da
biblioteca podem não fornecer detalhes HTTP; não inventar diagnósticos.

A suíte contém um teste funcional com `8.8.8.8`: ele usa os arquivos reais
quando estão instalados e é marcado como skipped em ambientes, como o CI, que
não possuem as bases privadas.

## Desenvolvimento com Docker

Alternativa ao PHP local: o contêiner traz PHP 8.3, Composer, as extensões
listadas em [requisitos de hospedagem](../docs/backend-hosting-requirements.md)
e o Xdebug. É um ambiente de desenvolvimento; a produção (DreamHost) não usa
contêineres. Requer Docker com Compose 2.20 ou superior (`docker compose`).

```sh
cd backend
docker compose up
```

Na primeira execução o contêiner cria o `.env` a partir do `.env.example`
(se ele não existir), roda `composer install`, gera a `APP_KEY`, aplica as
migrations e o seed e inicia `php artisan serve`. A API fica em
`http://localhost:8000`; confira com `http://localhost:8000/ping`. O código é
um bind mount de `backend/`, então `vendor/`, `.env` e `database/database.sqlite`
ficam na sua pasta e as edições valem sem rebuild. Para subir também o frontend
em contêiner, rode `docker compose up` na raiz do repositório (veja o
[README do frontend](../frontend/README.md)); ou use `npm run dev` na máquina, pois
o proxy do Vite já aponta para `localhost:8000`.

- **SQLite (padrão):** o mesmo banco do desenvolvimento local, com
  `MAIL_MAILER=log`.
- **MySQL 8.4:** `docker compose --profile mysql up` sobe também o serviço
  `mysql`; o contêiner `app` o detecta, usa-o e roda as migrations e o seed nele.
  Os dados ficam no volume `mysql-data` (`docker compose down -v` apaga). O
  banco é publicado só em `127.0.0.1:3306` (mude com `MYSQL_PORT`) com credenciais
  de desenvolvimento descartáveis (`MYSQL_DATABASE`, `MYSQL_USER` e
  `MYSQL_PASSWORD`, padrão `gaydevs`).
- **Scheduler:** `docker compose --profile scheduler up` acrescenta
  `schedule:work`, equivalente ao cron de um minuto da produção. Os profiles
  combinam (`--profile mysql --profile scheduler`).
- **OTP e e-mail:** dentro do Docker o padrão é o **Mailpit**: os e-mails do app
  chegam a ele por SMTP e aparecem em `http://localhost:8025` (ou
  `http://<ip-da-máquina>:8025` de outro aparelho). Peça o código no frontend,
  abra essa página e leia o e-mail. Fora do Docker o padrão continua `log`, com o
  código em `storage/logs/laravel.log`. A escolha é feita quando o contêiner
  `app` inicia: sem o serviço `mailpit` no ar, ele cai para `log` (se o Mailpit
  cair depois, o envio falha até reiniciar o `app`), e o log vai para a saída do contêiner
  (`docker compose logs -f app`). `MAIL_FROM_ADDRESS` usa `dev@gaydevs.test`
  quando o `.env` o deixa vazio.
- **Comandos:** `docker compose exec app php artisan ...` e
  `docker compose exec app composer test`. Eles leem o `.env` (SQLite), não o
  MySQL do profile; a suíte usa seu próprio banco em memória e não toca nos dados
  de desenvolvimento. Para a suíte em MySQL, siga a seção de teste isolado acima.
- **Rede (HTTP):** as portas 8000 (API) e 5173 (frontend) ficam em todas as
  interfaces, sem HTTPS, então outros aparelhos da rede abrem
  `http://<ip-ou-nome-da-máquina>:5173/gaydevs/platform/`. **Por padrão, qualquer nome ou IP é
  aceito** (Vite e login por cookie), sem configurar nada: `LAN_HOSTS` vazio libera
  qualquer host neste ambiente de desenvolvimento. Isso desliga a proteção `allowedHosts` do Vite contra
  DNS rebinding, e o Adminer do mesmo ambiente abre o SQLite sem senha: use só em rede de confiança
  e com os dados fictícios do seed. Para **restringir** a hosts específicos, informe-os em `LAN_HOSTS`,
  separados por vírgulas, de preferência no `.env` da raiz (veja "Configuração persistente" abaixo) ou em
  `LAN_HOSTS=minha-maquina,192.168.0.10 docker compose up -d`; `LAN_HOSTS=*` volta a liberar tudo.
  **`LAN_HOSTS` vale para todos os serviços do mesmo `up`:** define o `allowedHosts` do Vite
  (serviço `frontend`) e os hosts, com e sem a `FRONTEND_PORT`, do `SANCTUM_STATEFUL_DOMAINS`
  (serviço `app`; com a liberação geral entra `*:<FRONTEND_PORT>`). Com uma lista, recriar só um serviço
  desalinha os dois lados (o frontend aceita o nome, mas o login falha com "Não foi possível iniciar uma
  sessão segura", ou o inverso); depois de mudar `LAN_HOSTS`, rode `docker compose up -d` sem nomes de serviço.
  Ao iniciar, o `app` registra em `docker compose logs app` o `SANCTUM_STATEFUL_DOMAINS` efetivo e o
  modo (qualquer host ou lista); com uma lista, o Vite também aponta `LAN_HOSTS` na página de host bloqueado.
  O aparelho precisa resolver o nome (DNS ou mDNS); senão use o IP. O MySQL
  continua só em `127.0.0.1`. Libere as portas 5173 e 8000 no firewall, se houver.
- **Configuração persistente (`.env` da raiz):** copie `.env.example` para `.env` na raiz
  (`cp .env.example .env`; ele não é versionado) e descomente o que precisar:
  `COMPOSE_PROJECT_NAME`, `API_PORT`, `FRONTEND_PORT`, `MAILPIT_PORT`, `ADMINER_PORT`,
  `LINKS_PORT`, `MYSQL_PORT`, `XDEBUG_PORT` e `LAN_HOSTS`. Assim `docker compose up -d`,
  `exec` e `down` não repetem variáveis. O arquivo vale só para comandos rodados **na raiz**;
  dentro de `backend/` o Compose lê o `backend/.env`, que é o do Laravel. Variáveis do shell ou da
  linha de comando prevalecem sobre ele, e sem o arquivo valem os padrões de sempre
  (`docker compose up` sem argumentos).
- **Candidatura:** a tela `/gdevs/apply` só abre com um WhatsApp de suporte
  válido (`WHATSAPP_SUPPORT`, vazio no `.env.example`); o contêiner usa um número
  fictício (`+5511900000000`), que o `.env` pode substituir. Fora do Docker, defina
  essa variável para a tela carregar. O cookie da candidatura é `Secure` por padrão
  e o navegador o descarta em HTTP fora de `localhost`; o contêiner define
  `APPLICATION_COOKIE_SECURE=false` (só para o servidor, e o `.env` prevalece), e
  em produção esse valor deixa o cadastro indisponível.
- **Administrador e candidaturas de teste:** o seed cria o administrador
  `admin.gdev@admin.test` (login por OTP, lido no Mailpit) para revisar candidaturas em
  `/applicants`. Para ter candidaturas em todos os estados, rode
  `docker compose exec app php artisan db:seed --class=ApplicantDemoSeeder` (só em
  ambiente local; repetir substitui os dados de demonstração). Com o profile `mysql`,
  o `exec` lê o `.env` (SQLite); aponte para o MySQL com
  `docker compose exec -e DB_CONNECTION=mysql -e DB_HOST=mysql -e DB_PORT=3306 -e DB_DATABASE=gaydevs -e DB_USERNAME=gaydevs -e DB_PASSWORD=gaydevs app php artisan db:seed --class=ApplicantDemoSeeder`.
- **Página de endereços:** `http://localhost:8088` (`LINKS_PORT`) lista API, frontend, Mailpit e Adminer com as portas do grupo, usando o nome ou IP com que foi aberta, e mostra se cada serviço está no ar.
- **Interface do banco (Adminer):** `http://localhost:8080` (`ADMINER_PORT`). SQLite:
  abra `http://localhost:8080/?sqlite=&username=&db=/app/database/database.sqlite` e clique
  em Login, sem senha. MySQL (profile `mysql`): `http://localhost:8080/?server=mysql&username=gaydevs&db=gaydevs`,
  senha `gaydevs` (as credenciais descartáveis do compose). Aceita edição direta dos dados. Fica em todas as interfaces, como o resto do grupo, e o SQLite abre
  sem senha: use só em rede de confiança (decisão registrada na spec).
- **Grupos paralelos (várias issues ao mesmo tempo):** quando a pasta indicada reúne vários
  worktrees, cada trabalho novo começa em um worktree novo, criado da `origin/develop`
  recém-baixada (`git fetch origin develop && git worktree add --detach ../issue-170 origin/develop`;
  a branch da Issue nasce dentro dele com `from-issue.mjs --start`). Quando a pasta indicada é um
  único worktree, pergunte antes se pode continuar nele: atualizá-lo e criar ou trocar de branch.
  Cada pasta é um projeto Compose isolado (o nome do projeto é o da pasta), então cada worktree
  usa portas diferentes: `API_PORT`, `FRONTEND_PORT`,
  `MAILPIT_PORT`, `MYSQL_PORT`, `ADMINER_PORT`, `LINKS_PORT` e `XDEBUG_PORT`.
  O jeito mais simples é um `.env` na raiz de cada worktree, com um nome de projeto único
  e portas próprias (veja "Configuração persistente"):

  ```sh
  # .env (na raiz do worktree)
  COMPOSE_PROJECT_NAME=issue-39
  API_PORT=8001
  FRONTEND_PORT=5174
  MAILPIT_PORT=8026
  ADMINER_PORT=8081
  LINKS_PORT=8089
  XDEBUG_PORT=9004
  LAN_HOSTS=minha-maquina
  ```

  Depois, na raiz, `docker compose up -d`, `exec` e `down` valem sem argumentos. Sem `.env`, passe
  as variáveis em **todo** comando (`API_PORT=8001 FRONTEND_PORT=5174 ... docker compose up -d`).
  Rodando de dentro de `backend/`, todo worktree tem a pasta `backend` e o mesmo nome de projeto
  padrão: defina um nome único (`COMPOSE_PROJECT_NAME=issue-39` ou `docker compose -p issue-39`) e
  use o mesmo nos comandos `exec` e `down`. Em cada grupo, `LAN_HOSTS` usa a `FRONTEND_PORT` dele,
  vale para todos os serviços (suba-os juntos) e o perfil do VS Code precisa da `XDEBUG_PORT`
  correspondente. Para ver os grupos no ar, `docker compose ls`; o `docker ps` mostra os
  contêineres prefixados pelo nome do projeto, e este comando os agrupa por projeto:

  ```sh
  docker ps --format '{{.Label "com.docker.compose.project"}}\t{{.Names}}\t{{.Status}}\t{{.Ports}}' | sort | column -t -s $'\t'
  ```

  Os comandos dos agentes
  (`docker compose exec app php artisan test`, `composer test`, `composer lint`) valem
  dentro do contêiner, sem PHP no host.
- **Banco compartilhado:** o SQLite fica em `backend/database/database.sqlite`, no
  bind mount. Dois ambientes apontando para a mesma pasta (por exemplo, dois
  projetos Compose) usam o mesmo arquivo e podem dar `database is locked`; suba
  um só ou defina `SQLITE_DATABASE` (caminho dentro do contêiner) em um deles.
- **Permissões:** a imagem usa UID/GID 1000 por padrão. Em Linux com outro
  usuário, defina `HOST_UID` e `HOST_GID` (por exemplo
  `HOST_UID=$(id -u) HOST_GID=$(id -g) docker compose up --build`).
  Se o arquivo `.env` contiver variáveis com esses nomes, o Compose as usa.

### Depurar com Xdebug no Docker

O Xdebug está sempre carregado, mas com `xdebug.start_with_request=trigger`:
só depura requisições com `XDEBUG_TRIGGER` (query string, cookie ou extensão do
navegador), por exemplo `http://localhost:8000/ping?XDEBUG_TRIGGER=1`. Abra o
VS Code, instale a extensão recomendada (`xdebug.php-debug`) e inicie o perfil
**Listen for Xdebug (Docker)** de `.vscode/launch.json`, que mapeia `/app` do
contêiner para `backend/`. O contêiner conecta em `host.docker.internal:9003`
(mapeado para o host também em Linux). O perfil **Listen for Xdebug** continua
valendo para o PHP local.

## Verificações

O backend aceita os dois estilos de teste: Pest (`test(...)` e `expect(...)`)
e classes PHPUnit (`TestCase` e métodos `test*`). Ambos rodam pela mesma suíte:

```powershell
composer lint
composer test
composer test:parallel
composer test:random
composer audit --locked
```

Os testes locais usam SQLite. O workflow `Backend Test` repete migrations e a
suíte em SQLite e MySQL 8.4. Para uma execução MySQL local, use o ambiente
isolado descrito acima (`php artisan test --env=mysql.testing`); nunca aponte a
suíte para o banco de desenvolvimento.

## Produção

O workflow instala as dependências antes do envio e usa um `.env` externo ao
repo. Produção executa somente `php artisan migrate --force`, que aplica
migrations pendentes sem apagar dados; `migrate:fresh` é restrito a
desenvolvimento/CI. Consulte os
[requisitos de hospedagem](../docs/backend-hosting-requirements.md) antes de
instalar ou mover o backend para outro servidor. Valores, comandos e evidências
do ambiente real devem permanecer em registro local não versionado.
