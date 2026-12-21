# Frontend

Aplicação web React/Vite do gaydevs-platform.

## Versão do Node

O arquivo `.nvmrc` registra a versão de referência usada no CI; com nvm, execute
`nvm use` dentro de `frontend/` antes de instalar as dependências.

## Desenvolvimento

```powershell
cd frontend
npm ci
npm run dev
```

O Vite escuta na LAN por padrão. Abra no navegador a URL `Local` ou `Network`
exibida no terminal, normalmente:

```text
http://localhost:5173/gaydevs/platform/
http://<ip-do-computador>:5173/gaydevs/platform/
```

O proxy de desenvolvimento encaminha `/gaydevs/api` para o backend em
`http://localhost:8000`. Inicie a API conforme o [README do backend](../backend/README.md).

## Desenvolvimento com Docker

Alternativa ao Node local: o contêiner usa a mesma versão do `.nvmrc` (24.15.0) e
roda o `npm run dev`. O jeito mais simples é subir API e frontend juntos a partir da
**raiz** do repositório (o `compose.yaml` de lá inclui o de `backend/` e o de
`frontend/`):

```sh
docker compose up
```

O frontend fica em `http://localhost:5173/gaydevs/platform/` (também na LAN, como no
Vite local). O contêiner instala as dependências na primeira vez e sempre que o
`package-lock.json` muda; `node_modules` fica no volume `frontend-node-modules`,
isolado da sua pasta (o Docker deixa um `node_modules/` vazio, de dono root, em
`frontend/`; ele é ignorado pelo Git). Os profiles `mysql` e `scheduler` da API
valem aqui também (`docker compose --profile mysql up`). Para abrir o frontend
por nome de máquina ou IP da rede, nada é preciso: no Docker o Vite e o login aceitam qualquer host
por padrão (só para desenvolvimento, em rede de confiança; detalhes e o aviso de segurança no
[README do backend](../backend/README.md)). Para restringir a hosts específicos, use `LAN_HOSTS`, de
preferência no `.env` da raiz (`cp .env.example .env`). Ele vale para todos os serviços do mesmo `up`:
suba API e frontend juntos (`docker compose up -d`), pois recriar só o frontend com uma lista deixa a
API sem o host e o login falha. Fora do Docker, o equivalente do Vite é `VITE_ALLOWED_HOSTS` (lista de
nomes).

Para rodar vários trabalhos ao mesmo tempo, cada worktree tem o próprio `.env` (nome de projeto e
portas). Quando a pasta indicada reúne vários worktrees, cada trabalho novo começa em um worktree novo,
criado da `origin/develop` recém-baixada; quando é um único worktree, pergunte antes se pode continuar
nele, atualizá-lo e criar ou trocar de branch. Veja "Grupos paralelos" no
[README do backend](../backend/README.md).

Dentro do contêiner, `localhost` é o próprio frontend. Por isso o proxy do Vite
lê `VITE_API_PROXY_TARGET`, cujo padrão no compose é `http://app:8000` (o serviço
da API do compose da raiz). Sem a variável e fora do Docker, o padrão continua
`http://localhost:8000`.

Também é possível subir só o frontend, com `docker compose up` dentro de
`frontend/`. Nesse caso `app` não existe: aponte `VITE_API_PROXY_TARGET` para uma
API alcançável pelo contêiner. A API em contêiner publica a porta só em
`127.0.0.1`, que o contêiner do frontend não enxerga; use o compose da raiz, ou
inicie a API com `--host=0.0.0.0` e aponte para `http://host.docker.internal:8000`.

As verificações rodam assim (na raiz, ou dentro de `frontend/`):

```sh
docker compose exec frontend npm run lint
docker compose exec frontend npm run typecheck
docker compose exec frontend npm test
```

## Verificações

```powershell
npm run lint
npm run typecheck
npm test
npm run test:coverage
npm run build
```

`npm run test:coverage` gera o relatório em `coverage/`, que não é versionado.
`npm run build` executa o typecheck antes de criar a build de produção.

Os workflows usam Node.js 24.15.0 e os mesmos comandos: `frontend-test` executa
`npm test`; `frontend-lint` executa lint, typecheck e verificação de conteúdo.

Para validar o conteúdo e otimizar imagens, use os scripts opcionais:

```powershell
npm run check:content
npm run images
```

## Configuração

O frontend não precisa de uma variável de ambiente para descobrir a API durante
o desenvolvimento: a base é derivada de `import.meta.env.BASE_URL` usando
`../api/`. Em produção, a topologia atual publica `platform/` e `api/` como
diretórios irmãos na mesma origem.

O `.htaccess` é uma exceção: no DreamHost Shared Hosting, crawlers sociais são
redirecionados com `302` para a URL absoluta do endpoint de social preview. O
rewrite interno entre os diretórios irmãos foi validado retornando `404` nesse
ambiente.

Antes de migrar a API para outro path, origem ou hospedagem, consulte
[`docs/backend-hosting-requirements.md`](../docs/backend-hosting-requirements.md):
revise o caminho relativo usado pelo React, as URLs absolutas do `.htaccess` e
o proxy local do Vite.

## Testes no navegador (Playwright)

`npm run test:e2e` roda `e2e/*.e2e.ts` em 390×844 e 1280×800 contra o stack de desenvolvimento **já no ar**, com o seed de
desenvolvimento. Não faz parte do CI. Os cenários só leem dados (a confirmação de status é sempre cancelada); o login do
admin é feito pela tela, com o código lido no Mailpit. As capturas saem em `e2e/screenshots/`, fora do git.

Na primeira vez: `npx playwright install chromium` (no Linux, `npx playwright install-deps chromium` instala as bibliotecas
do sistema). Para outros endereços, use `E2E_BASE_URL` (padrão `http://localhost:5173/gaydevs/platform/`) e
`E2E_MAILPIT_URL` (padrão `http://localhost:8025`).
