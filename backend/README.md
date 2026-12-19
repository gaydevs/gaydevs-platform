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

- **Admins** fictícios fixos: `admin@local.test` ("Admin Dev", o mais fácil de achar: digite
  "admin" na tela de login), `marcelo.admin@admin.test`, `ricardo.admin@gestao.test` e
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
`DEVELOPMENT_SEED_ENABLED=true` (já é o padrão do `.env.example`) no comando padrão; os seeders
chamados direto com `--class` não verificam essa chave e também substituem dados. Podem ser repetidos com
`php artisan db:seed`, sem duplicar dados: o tráfego do seed, as candidaturas de demonstração e
as enquetes desse seed são recriados, e o restante é atualizado por e-mail. O deploy nunca
executa seeders. Como tudo passa pelas rotas do sistema, o seed leva cerca de um minuto
(menos sem Xdebug).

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
`backend/storage/logs/laravel.log`:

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
