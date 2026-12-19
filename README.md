# gaydevs-platform

Plataforma da comunidade gaydevs.

## Estrutura

- `backend/`: API e serviços da plataforma.
- `frontend/`: aplicação web.

## Comece

1. Leia [CONTRIBUTING.md](CONTRIBUTING.md) e o [fluxo de trabalho](docs/development-workflow.md).
2. Consulte a documentação específica do [backend](backend/README.md).
3. Consulte a documentação específica do [frontend](frontend/README.md).

## Ambiente com Docker

Com apenas o Docker instalado, `docker compose up` na raiz sobe a API
(`http://localhost:8000`) e o frontend (`http://localhost:5173/gaydevs/platform/`).
Detalhes nos READMEs do [backend](backend/README.md) e do [frontend](frontend/README.md).

## Regras importantes

- Não versione arquivos de ambiente, credenciais ou dados locais.
- Testes que possam recriar o banco devem usar uma base isolada do ambiente de desenvolvimento.
- Antes de instalar ou mover a API, consulte os [requisitos de hospedagem](docs/backend-hosting-requirements.md).
