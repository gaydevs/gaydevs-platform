# Tasks

Issue: https://github.com/gaydevs/gaydevs-platform/issues/39 · Plano aprovado: [plan.md](plan.md)
Aprovação do plan: luvittor, 2026-12-19, nesta sessão ("Aprovado, seguir").

## Execução

- [x] T001 Criar `backend/Dockerfile` (PHP 8.3, extensões exigidas, Xdebug em modo trigger), `backend/.dockerignore` e `backend/docker/entrypoint.sh`.
- [x] T002 Criar `backend/compose.yaml` com `app`, `mysql` (profile `mysql`) e `scheduler` (profile `scheduler`).
- [x] T003 Criar `.vscode/launch.json` com o perfil "Listen for Xdebug (Docker)" e `pathMappings`.
- [x] T004 Criar `frontend/Dockerfile`, `frontend/.dockerignore`, `frontend/docker/entrypoint.sh` e `frontend/compose.yaml`.
- [x] T005 Tornar o alvo do proxy do Vite configurável por `VITE_API_PROXY_TARGET`, com `http://localhost:8000` como padrão.
- [x] T006 Criar `compose.yaml` na raiz com `include` dos dois compose.
- [x] T008 Acesso pela rede por HTTP: API em todas as interfaces, `LAN_HOSTS` para Vite e Sanctum, documentado nos READMEs (alteração aprovada em 2026-12-19).
- [x] T009 Mailpit como e-mail padrão no contêiner (serviço, detecção no entrypoint e documentação); alteração aprovada em 2026-12-19.
- [x] T010 Tornar o `Secure` do cookie `gdev_applicant` configurável (`APPLICATION_COOKIE_SECURE`), com bloqueio em produção, testes e documentação.
- [x] T011 Mover as variáveis de desenvolvimento do servidor do Compose para o entrypoint, para que `exec`/testes rodem com `APP_ENV=testing`.
- [x] T012 Suporte a grupos paralelos: portas por variável, `FRONTEND_PORT` no Sanctum e `XDEBUG_PORT`.
- [x] T013 Criar o administrador de desenvolvimento no seed e o serviço Adminer, com documentação.
- [x] T014 Página de endereços do grupo (serviço `links`), com documentação.
- [x] T015 Smoke test `scripts/docker/smoke.mjs` (ainda sem execução completa registrada).
- [x] T007 Documentar o uso nos READMEs da raiz, do `backend/` e do `frontend/`, incluindo Compose 2.20 como mínimo.

## Validação

- [x] REQ-001/002/003/010: API em SQLite e com `--profile mysql`, extensões, propriedade dos arquivos.
- [x] REQ-005: OTP lido no Mailpit (`/api/v1/messages` retornou o e-mail com o código; interface em `:8025` responde 200).
- [x] REQ-006: Xdebug conecta a um listener na 9003 só com `XDEBUG_TRIGGER`.
- [x] REQ-007/009: proxy do Vite pelo compose da raiz; `typecheck` e lint do `vite.config.ts`.
- [x] REQ-004: profile `scheduler` mantém o `schedule:work` em execução (serviço em execução, tarefas agendadas rodando).
- [x] REQ-008: `docker compose up` isolado em `frontend/` com `VITE_API_PROXY_TARGET` serve `/gaydevs/platform/` (200).
- [x] REQ-012: IP da LAN e nome de máquina (`LAN_HOSTS`) abrem o frontend e o pedido de OTP retorna 202 por esses hosts; API responde em `<ip>:8000`.
- [x] REQ-013/015: 55 testes de candidatura passam no contêiner (`ApplicationAuthTest`, `ApplicationPlatformTest`).
- [x] Fluxos principais testados por luvittor no ambiente Docker em 2026-12-19: candidatura, aprovação de candidatura e enquetes (criar, votar e encerrar), todos funcionando (relato do gdev; sem detalhes adicionais registrados).
- [x] REQ-019: `node scripts/docker/smoke.mjs` executado em 2026-12-19, com o ambiente em uso parado: 9 testes passaram e 1 (MySQL, só com `--mysql`) foi ignorado. A execução ao lado de um ambiente em uso (REQ-014) não foi repetida depois dos ajustes.
- [x] Perfil "Listen for Xdebug (Docker)" validado por luvittor em 2026-12-19, com o VS Code em Remote-SSH no `survivor`: o breakpoint em `backend/routes/api.php` parou ao chamar a API com `XDEBUG_TRIGGER=1` (relato do gdev).
- [ ] Criar o PR para `develop` e obter a revisão de outro gdev.

Tasks permanecem neste arquivo; não gerar Issues automaticamente.
