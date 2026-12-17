# Matriz de validação — 00113

Revisão de implementação, não aprovação humana. Evidência automatizada em SQLite/PHP 8.4 e React/Vitest; MySQL específico passou no CI; smoke HTTPS integrado executado no Survivor em 2026-11-27. Os nomes abaixo identificam os arquivos de testes, não resultados de produção.

| REQ | Evidência / limite |
| --- | --- |
| 001 | AppApplications, ApplicationPage: CTA, proposta e gate |
| 002 | ApplicationAuth: OTP, antispam, quotas e unverified; Turnstile com chaves de teste e Siteverify real, aceite e recusa, no navegador (QA 3.6) |
| 003 | ApplicationPage, ApplicationWorkflow: progresso, etapas, revisão e retomada; inspeção visual humana em desktop e mobile (QA 3.2 e 3.3) e recarga no meio do fluxo (QA 3.5) |
| 004 | ApplicationProfile, ApplicationWorkflow, ApplicationPage: handles, origem livre e ausência GitHub; ApplicationBirthDate, ApplicationPage, AdminApplications: data de nascimento e menor de 18 (D1) |
| 005 | ApplicationProfile: allowlist de hosts e paths, sem consulta de rede; existência dos perfis conferida manualmente (C1, 2026-12-03) |
| 006 | ApplicationAuth, ApplicationPage: contato após OTP e redes |
| 007 | ApplicationWorkflow, ApplicationPage, ApplicationPlatform: aceites versionados da entrada e da etapa final, página pública e consentimento antes do OTP; bloqueio de ativação enquanto minuta |
| 008 | ApplicationWorkflow: intenção única, e-mail diário único aos admins sem dados pessoais e falhas SMTP simuladas; ApplicationPage: pending; envio e e-mail diário no navegador com transporte log (QA 3.6) |
| 009 | ApplicationWorkflow, AdminApplications, ApplicationBirthDate: ordenação, abas (inclusive "menores de 18", D2), autorização, notas, decisão e ficha inexistente (T046); inspeção humana do admin (QA 3.4), deep links e abas pelo endereço (QA 3.5) |
| 010 | ApplicantLifecycle, ApplicantConcurrency, ApplicationWorkflow: atomicidade e unicidade |
| 011 | ApplicationAuth, ApplicantLifecycle: histórico, retomada, reentrada e membro existente |
| 012 | Onboarding removido em 2026-12-14 a pedido do gdev solicitante (T045). ApplicationPlatform: sessão sem campos de onboarding e rota de visto inexistente; routes, AppApplications, AccountHeader: /onboarding não encontrada e sem item de menu. Operações externas seguem manuais |
| 013 | ApplicantFoundation, ApplicantLifecycle, ApplicationWorkflow: eventos, dados e histórico; sem dashboard/purge |
| 014 | ApplicationAuth, ApplicationSecurity, ApplicantConcurrency, regressão OTP/polls: isolamento e segurança; cookies Secure/HttpOnly e acesso negado confirmados em HTTPS local; sessões de candidato e de membro no mesmo navegador e 401/403 no admin (QA 3.5) |

## Cenários de aceite na ordem da spec

| # | Evidência automatizada | Estado/limite |
| --- | --- | --- |
| 1 | CTA e apresentação (AppApplications, ApplicationPage) | Testado |
| 2 | Tela inicial: duas marcações antes do campo de e-mail (ApplicationPage) | Testado |
| 3 | Turnstile/cotas inválidas (ApplicationAuth) | Testado; recusa real com o secret de teste que sempre falha: 422, sem código e sem e-mail (QA 3.6). O registro `unverified` criado antes no `/start` é risco aceito |
| 4 | Unverified, OTP e draft (ApplicationAuth) | Testado |
| 5 | Expiração, replay e finalidade (ApplicationAuth) | Testado |
| 6 | Sessão, persistência e retomada (ApplicationAuth/Workflow/Page) | Testado; recarga no meio do fluxo no navegador (QA 3.5) |
| 7 | Confirmação GitHub ausente (ApplicationWorkflow/Page) | Testado |
| 8 | Origem livre, busca sem acento e obrigatoriedade (ApplicationWorkflow/Page) | Testado |
| 9 | Data de nascimento: validação, menor de 18 parado com WhatsApp e data travada, desbloqueio aos 18, marca e avisos ao admin (ApplicationBirthDate/Workflow, ApplicationPage, AdminApplications) | Testado (D1, 2026-12-06); prints do fluxo real em 2026-12-07 |
| 10 | Formato e domínio das três redes, sem consulta automática (ApplicationProfile) | Testado conforme C1: existência conferida pelo admin |
| 11 | Submissão incompleta/aceites (ApplicationWorkflow/Page) | Testado |
| 12 | Submissão, intenção única, WhatsApp (ApplicationWorkflow/Page) | Testado; no navegador, envio e e-mail diário único aos admins (transporte log), ficha "avisada" (QA 3.6) |
| 13 | Pending somente leitura e retomada (ApplicationAuth/Workflow/Page) | Testado |
| 14 | Bloqueio de acesso alheio/admin (ApplicationAuth/Workflow/AdminApplications) | Testado; candidato (401) e membro comum (403) barrados no navegador (QA 3.5) |
| 15 | Fila, abas, notas e decisões (ApplicationWorkflow/AdminApplications/ApplicationBirthDate) | Testado; aprovação/recusa também no navegador; aba "menores de 18" (D2) com prints em 2026-12-07 |
| 16 | Aprovação e membro único (ApplicantLifecycle/Concurrency/Workflow) | SQLite e MySQL CI aprovados; aprovação pela UI e login do novo membro com o e-mail da candidatura (QA 3.6) |
| 17 | Recusa e nova candidatura com histórico (ApplicationAuth/Workflow) | Testado |
| 18 | E-mail de membro existente (ApplicationAuth) | Testado; "já é gdev?" no navegador (QA 3.5 e 3.6) |
| 19 | Onboarding e inclusão manual | Onboarding removido em 2026-12-14 (T045); inclusão nos grupos segue manual, sem automação no código |
| 20 | Login e funcionalidades legadas (suítes OTP/polls) | Regressão automatizada |
| 21 | Eventos e aceites preservados (ApplicantFoundation/Lifecycle/Workflow) | Testado |

Smoke automatizado Chromium 390x844 e 1366x900 com API simulada: seis telas por resolução, sem overflow horizontal ou erros JS. CI do código 42fb0a8: [execução verde](https://github.com/gaydevs/gaydevs-platform/actions/runs/46012469208); upgrades e concorrência aprovados em SQLite e MySQL. Smoke integrado posterior comprovou HTTPS local, deep links, cookies/CSRF, Turnstile de teste, transporte log, aprovação/recusa e login (o onboarding verificado ali foi removido depois, T045). A inspeção visual humana foi feita no QA de 2026-12-11 a 2026-12-15 (ver abaixo); a compatibilidade do host de produção ficou na T037. Não utilizar dados reais. Ver docs/applications-operations.md.

## T029 — ajuste de privacidade

Concluída em 2026-12-08; decisões no E1 e em "Riscos aceitos" da spec.

- Testar acesso direto a `#privacy` e link no rodapé (inclusive membro logado), aceite antes do OTP, recusa de versão obsoleta, ausência de gravação de dados sem aceite vigente, cinco checks que enviam sete chaves e links para as seções.
- Verificar manualmente canal efetivo, identificação do controlador via atendimento, fornecedores/transferência internacional, configuração e textos finais antes de release. A inspeção visual humana foi feita na T032 (fechada em 2026-12-15); a verificação do host está na T037.


## Evidência integrada — 2026-11-27

Código e8dffcd, CI Required, SQLite, MySQL, lint/audits e SonarCloud aprovados. Chromium 159 com frontend buildado, proxy HTTPS restrito a loopback (certificado autoassinado aceito pelo navegador de teste), Laravel real, SQLite em diretório descartável, sessões/cookies reais, chaves públicas dummy e Siteverify real da Cloudflare, transporte de e-mail log (sem envio externo). Duas candidaturas sintéticas em 390x844 e 1366x900. Verificado: página de privacidade pública e rodapé, envio sem aceite recusado (422), OTP válido, cookie candidato Secure/HttpOnly, acesso administrativo negado (401), identificação, refresh de draft, perfis, origem, cinco checks, submissão e refresh de pending. Admin autenticado via OTP e API de login, decisões de aprovação e recusa pela UI. Banco confirma um aprovado, um recusado e apenas um novo membro. Worker processou dois avisos, segunda execução zero. Novo membro autenticado via OTP, onboarding automático e admin negado (403). Cinco screenshots sintéticos, sem overflow nos pontos capturados. Matriz confrontada com 14 REQs e 19 cenários da spec; cenários negativos e regressões restantes cobertos pelas suítes, não todos repetidos no navegador.

Jobs Survivor: job_01M8FCQK2600P5M2AQEDFRDHA3 (limite de 160s atingido após aprovação/recusa; evidência parcial em log e banco), job_01M8FCXMWW00AH9R0W5F1E54BY (notificações e onboarding, sucesso). Inspeção visual humana e compatibilidade com HTTPS/CSP/SMTP/MySQL do host real não realizadas. Não equivalem a teste de produção. T032 segue aberta somente para essas verificações e inspeção. T029 segue aberta para validação operacional de privacidade e gate FINALIZED.

- Regressão de rollback: ApplicantUpgradeTest (SQLite, 22 assertions) comprova upgrade/rollback/reupgrade com OTP e tentativas legados, preservação das FKs e bloqueio de destinatário histórico divergente ou registro de candidatura. MySQL será validado no CI.

## Fechamento da T032 — 2026-12-15

QA manual no ambiente local (Laravel e Vite em desenvolvimento, MySQL local sem dados reais, Chromium, Turnstile com chaves de teste e Siteverify real da Cloudflare, e-mail com transporte log). Subtarefas:

- Inspeção visual do candidato em desktop (17 telas, 2026-12-11) e mobile (2026-12-14), aprovadas pelo gdev solicitante em 2026-12-14, junto com um teste manual dele em desktop, celular e tablet.
- Inspeção visual do admin em desktop e mobile, feita pelo gdev solicitante em 2026-12-14.
- Deep links, sessão e acesso, 33 verificações automatizadas no navegador (2026-12-14): recarga no meio do fluxo, `/applicants/ID` e `?status=` direto (antes e depois do login), sessões de candidato e de membro no mesmo navegador se encerrando mutuamente, candidato (401) e membro comum (403) barrados no admin, e-mail de membro levando a "já é gdev?". Única falha, a ficha com ID inexistente ou inválido mostrando a mensagem crua do backend, corrigida na T046; o mesmo problema nas enquetes, fora desta feature, virou a Issue #139.
- Smoke do Turnstile e do e-mail fake (2026-12-15), do pedido do código até a aprovação: widget carregado da Cloudflare, token aceito, código no e-mail da pessoa, envio, e-mail diário aos admins (a tarefa agendada rodada manualmente) com contagem e link e sem dados pessoais, ficha "avisada", aprovação pela UI, login do novo membro e "já é gdev?" na sessão de candidatura. Recusa com o secret de teste que sempre falha: 422, mensagem "Não foi possível validar a proteção antispam.", sem código e sem e-mail; a tela de envio continua aberta com "voltar", como pede o cenário 2.
- Confronto final: os 14 REQs e os 21 cenários acima foram conferidos contra a spec atual (REQ-012 reduzido às operações externas manuais desde a remoção do onboarding) e contra os nomes dos testes existentes nas suítes citadas. CI do commit `37ad942` verde: backend em MySQL e SQLite, lint, audits, frontend, SonarCloud e contrato SDD.

Fora da T032: validação no host de produção (T037), Turnstile real (T034) e `.env` de produção (T036).
