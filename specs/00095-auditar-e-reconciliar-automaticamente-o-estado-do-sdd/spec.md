# 00095 — Integridade do SDD: prevenção e auditoria somente leitura

Issue: https://github.com/gaydevs/gaydevs-platform/issues/95
Estado: revisão de escopo de 2026-12-16, continuidade autorizada pelo gdev; plano revisado pendente de aprovação.
Risco: High mantido até nova decisão explícita do gdev. Priority: Medium.
A revisão substitui a proposta de reconciliação com escrita automática; os artefatos anteriores permanecem no histórico Git. O plano e as tasks anteriores não autorizam implementar o novo escopo.

## Contexto

Em 27/11/2026 foram observadas 11 regressões In Progress → Backlog em quatro issues (#113, #114, #115, #117) pelo ator github-project-automation. O gatilho específico não foi reproduzido na fixture #123. Na reauditoria de 16/12/2026, a API GraphQL retornou 60 cards atuais, 79 eventos de Status desde 27/11, sem paginação pendente; nenhuma regressão nativa para Backlog foi observada entre 28/11 e 16/12 nesses cards, mesmo sem o PR #126 integrado. Os 30 cards Done e cinco Canceled correspondem a issues fechadas. A sincronização dos novos Issue Statuses é uma hipótese relevante, não causa comprovada. Sua configuração efetiva não foi confirmada pela API pública.

A regularização inicial de oito issues entregues foi registrada na #95 em 27/11. A #142 já corrigiu em develop um dos testes do PR #126.

## Objetivo

Prevenir inconsistências nas transições que já integram o SDD e oferecer diagnóstico útil, barato e independente do fluxo de PR. O Project continua sendo a fonte de verdade do Status SDD; os scripts existentes e os gates humanos continuam governando o ciclo de trabalho. Não criar uma segunda autoridade que reconstrua ou promova estados históricos automaticamente.

## Requisitos

- REQ-001: Reutilizar o card existente; adicionar somente quando ausente. Verificar alterações de Status e fechamento, tratar no-op e falhas parciais sem repetir mutações cegamente. Não sobrescrever estado concorrente detectado nem declarar sucesso sem confirmação. Explicitar o limite de concorrência da API.
- REQ-002: Manter os contratos e gates humanos dos scripts SDD, inclusive fechamento somente no fluxo de release ou decisão terminal autorizada. Bloquear from-issue --start sem Priority válida. Tratar falhas transitórias de leitura com tentativas limitadas; não ampliar privilégios nem contornar proteções.
- REQ-003: Auditoria exclusivamente de leitura, incluindo execução manual, escopo por issue e execução periódica. Detectar card ausente, Status ausente/desconhecido, card duplicado, divergência entre estado da issue e status terminal, Priority ausente e issue aberta sem tipo (exceto Team Access identificado). Ignorar tipos fora do SDD. Pode apontar sinais objetivos de atividade incompatível e regressões nativas observadas, sem deduzir gate aprovado ou etapa correta. Um caso inconsistente não impede o relatório dos outros; falha de coleta fica explícita.
- REQ-004: O relatório detalhado fica restrito à execução autenticada. Em CI público, divulgar somente resultado agregado não sensível (ou manter relatório em destino privado autorizado). Falta de acesso ou coleta incompleta não equivale a auditoria limpa. Não bloquear PRs por inconsistências globais do Project. Preservar a minutagem 24.
- REQ-005: Manter suíte de testes SDD no CI e testes de regressão em sandbox sem rede. Revalidar as transições existentes, idempotência, Priority, fechamento parcial e auditoria somente leitura, incluindo conflitos e falhas. A validação não exige reconstruir toda a história de branches, specs, PRs, releases e deploys.
- REQ-006: Conferir a opção Sync with issue status na interface do Project e, caso habilitada, solicitar autorização antes de alterar; manter as automações nativas atuais até evidência de conflito. Registrar a limitação de acesso à configuração, se necessário. Acompanhar recorrências na #125 sem atribuir causa raiz não comprovada.

## Critérios de aceite

- Scripts reutilizam cards, verificam persistência e não avançam diante de conflito observado; repetição segura e ausência de Priority cobertas por testes.
- A auditoria reporta os problemas objetivos listados em REQ-003 e não executa mutações em nenhum modo. Não oferece fechamento, promoção ou correção automática; flags de escrita antigas são recusadas.
- Execuções manual/agendada têm resultado útil e seguro, respeitando permissões. Token adicional somente se necessário e autorizado; nenhum secret em repositório/log.
- Suite SDD completa passa no CI atualizado com develop, sem reduzir os gates existentes.
- Diagnóstico de novembro, reauditoria de dezembro, regularização inicial e limitações registrados. Nova validação controlada de persistência sem interferir em issues de produto; causa raiz pode permanecer inconclusiva, explicitamente acompanhada na #125.
- CodeRabbit reavaliado contra o escopo reduzido; achados procedentes nas operações mantidas tratados antes da revisão humana. PR/release continuam sujeitos às aprovações normais.

## Fora do escopo

Reconciliação com escrita automática, reconstrução de gates históricos, inferência de status correto por branches/PRs/releases/deploys, fechamento automático pela auditoria, criação de uma nova máquina de estados, mudança de configurações do Project sem autorização e automação de aprovações/merge/deploy.

## Aprovações

Escopo original e risco High: aprovados em 27/11/2026 (spec fb7b8c2); plano original aprovado separadamente (124647d). A reavaliação de 16/12 propôs reduzir o escopo; o gdev autorizou prosseguir com essa revisão. Após a apresentação da spec revisada (c8a17a9), o gdev autorizou avançar em 16/12/2026: “acesse vc a interface e tudo mais o que precisar” e “continue”. Registra-se a autorização para a revisão técnica, sem presumir aprovação do novo plano ou dos gates posteriores. O plano anterior permanece histórico.
