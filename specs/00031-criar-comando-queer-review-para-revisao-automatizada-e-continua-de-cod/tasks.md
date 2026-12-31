# Tasks

Issue: https://github.com/gaydevs/gaydevs-platform/issues/31 · Plano aprovado: [plan.md](plan.md)
Aprovação do plan: gdev `luvittor`, 2026-12-19, comentário
https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7861881562

Convenções:

- `[P]` indica uma task que pode correr em paralelo com as outras `[P]` da mesma
  fase, porque toca arquivos diferentes.
- Os testes vêm antes da implementação de cada peça.
- Durante a iteração, rode só os arquivos de teste afetados. A suíte completa
  (`node scripts/sdd/test.mjs`) roda ao fim de cada fase.
- Referências: D = [research.md](research.md), contratos em
  [contracts/sdd-review-cli.md](contracts/sdd-review-cli.md) e o modelo em
  [data-model.md](data-model.md).

## Fase 1 — Núcleo e schemas

- [x] T001 [P] Criar os schemas `round`, `finding`, `decision` e `waiver` em
  `.agents/skills/sdd-review/schemas/`, conforme o data-model.
  Ajuste técnico: o formato virou validadores em código (`validateRecord` em
  `scripts/sdd/review-core.mjs`), sem arquivos JSON Schema. Isso evita duplicar o
  formato e manter um validador genérico. O formato está documentado no
  data-model, e o waiver ganhou `stage: risk` / `kind: risk-reduction`.
- [x] T002 [P] Criar um validador de schema mínimo, sem dependências, para o
  subconjunto usado pelos schemas, em `scripts/sdd/review-schema.mjs`. Incluir
  testes de documentos válidos, inválidos e campos desconhecidos em
  `scripts/sdd/review-core.test.mjs`.
  Feito como `validateRecord` em `review-core.mjs` (ver T001), com testes de
  válidos, malformados e campos desconhecidos em `review-core.test.mjs`.
- [x] T003 Testes e funções em `core.mjs`:
  - `specMarker()`;
  - `specRisk()`, que lê `Risk:` e `Fast-track risk:` e vale High quando há
    marcação sem risco;
  - normalização de documento (ignora `Estado:`, a seção de aprovação e o estado
    das caixas);
  - normalização de trecho e impressão digital (D2, D9).

  `specMarker`/`specRisk` ficaram em `core.mjs`, porque são compartilhadas com
  `from-issue`, `fast-track` e `pr-check`. As funções específicas da revisão
  ficaram em `scripts/sdd/review-core.mjs`.
- [x] T004 Testes e funções de leitura de `specs/*/reviews/`:
  - ordenação pela sequência e detecção de sequência repetida;
  - validação contra o schema;
  - estado derivado dos achados (open, fixed, dismissed-by-agent,
    decided-by-gdev, pre-existing, reabertura), conforme o data-model.
- [x] T005 Testes e função da matriz de revisões exigidas por risco e etapa,
  incluindo "task só exigida quando altera arquivos" e "task só gera aviso no CI".
  A matriz marca `task` como aviso. A detecção de quais tasks alteram arquivos
  depende do intervalo encadeado de commits e fica com a T011.
- [x] T006 Testes e funções para saber se uma revisão venceu:
  - hash normalizado de documento;
  - hash do diff de `--task`/`--branch` (git), excluindo `specs/*/reviews/`;
  - comparação com o escopo da rodada e cobertura por dispensa (`coversScope`).
- [x] T007 Testes e detecção de redução de risco: valor atual comparado com a
  primeira versão da spec na branch, liberado só por decisão de gdev.
- [x] T008 Implementar `scripts/sdd/review-check.mjs` (`--stage`, `--json`,
  código 2 em bloqueio, isenção sem marcação), com testes CLI na sandbox em
  `scripts/sdd/review-check.test.mjs`.
  Usa `git cat-file -p` em vez de `git show`, porque a guarda da sandbox libera
  só operações de Git somente leitura já conhecidas. A guarda não foi alterada.
- [x] T009 Rodar a suíte completa e registrar o resultado.
  2026-12-19: `node scripts/sdd/test.mjs` → 157 testes, 157 pass, 0 fail.
  Os testes novos são 4 em `core.test.mjs`, 24 em `review-core.test.mjs` e 9 em
  `review-check.test.mjs`.

Os ajustes da Fase 1 (T001, T002, T003, T005 e o `--stage` da T008) foram
confirmados por `luvittor` em 2026-12-19:
https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7862487135

## Fase 2 — Registro e decisões

- [x] T010 Testes e implementação de `scripts/sdd/review-context.mjs` para os
  modos locais (`--spec`, `--plan`, `--tasks`, `--task ID`, `--staged`,
  `--branch`):
  - manifesto, pacote de contexto por revisor e achados existentes com estado;
  - `record: false` fora de uma branch SDD;
  - saída em `/.tmp/sdd-review/`.

  O escopo de cada modo, a pasta da rodada e o formato de `raw/` e
  `verified.json` estão no contrato. O cálculo do escopo fica em
  `scripts/sdd/review-scope.mjs`, compartilhado com `review-record`,
  `review-decide` e `review-check`.
- [x] T011 Testes e implementação do intervalo encadeado de commits de
  `--task ID` (do commit da revisão de task anterior até `HEAD`).
  Usar esse intervalo para exigir a revisão de task só quando a task altera
  arquivos, como ficou pendente na T005.

  A primeira task parte de `origin/develop`. O diff da task cobre os arquivos
  que a branch altera diretamente, menos os registros em `specs/*/reviews/`. Task sem diff é recusada. O
  `review-check --stage pr` avisa (Medium/High) quando há alteração de código
  depois da última revisão de task. Limite: o merge de `develop` não é testado na
  sandbox, porque a guarda não permite `git merge`.
- [x] T012 Testes e implementação de `scripts/sdd/review-record.mjs`:
  - conferência do `quote` no commit revisado, com descarte em `dropped`;
  - impressão digital, deduplicação, verificações (`fixed`/`still-present`),
    sequência, `rN` e validação;
  - gravação imutável;
  - recusa da rodada seguinte ao teto sem decisão de gdev.

  Emenda de 2026-12-21 (T053): o teto deixou de ser 3 rodadas e virou a válvula de
  10 rodadas, contada só com achado bloqueante aberto (REQ-010 emendado). A recusa
  segue a mesma regra do `review-check`.
- [x] T013 Testes e implementação de `scripts/sdd/review-decide.mjs`:
  - decisões de agente, só para achados baixos ou médios fora de segurança;
  - decisões de gdev, com `--gdev` e `--human-approved`;
  - `reopen`;
  - dispensas `missing`/`stale` com `coversScope`.

  Também grava a dispensa de redução de risco (`--waive risk --kind
  risk-reduction`). `accepted-risk` é sempre decisão de gdev.
- [x] T014 Rodar a suíte completa e registrar o resultado.
  2026-12-19: `node scripts/sdd/test.mjs` → 197 testes, 197 pass, 0 fail.
  Os testes novos são 8 em `review-core.test.mjs`, 11 em `review-context.test.mjs`,
  12 em `review-record.test.mjs`, 7 em `review-decide.test.mjs` e 2 em
  `review-check.test.mjs`.

### Decisões da Fase 2 confirmadas pelo gdev

Estas regras foram tomadas durante a implementação e não estavam no plan, no
contrato ou no data-model aprovados. `luvittor` confirmou as sete em 2026-12-19 e
2026-12-20, na sessão de trabalho com agente (registro na Issue #31:
https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7896623414).
A decisão 2 foi confirmada com um ajuste: o diff da task cobre tudo o que a
branch altera diretamente, menos `specs/*/reviews/`.

1. **Formato da pasta da rodada.**
   - Mudança: o contrato dizia só "lê `raw/` e o resultado de `triage` e
     `verifier`". Agora ele define `raw/<revisor>.json`
     (`{ reviewer, durationMs, tokens?, findings }`, sem `fingerprint` nem
     `reviewer` nos achados) e `verified.json`
     (`{ independence, checks, findings, dropped, verifications }`). A validação
     é estrita: campo desconhecido, revisor fora da rodada ou verificação de
     achado que não está aberto recusam a gravação inteira.
   - Motivo: a saída do modelo é dado não confiável, e os prompts da Fase 3
     precisam de um formato fixo. A impressão digital é sempre calculada pelo
     script.
   - Afeta: T010, T012, contrato (tabela "Pasta da rodada"), data-model
     ("Arquivos fora do versionamento").
2. **Base e diff da revisão de task.**
   - Mudança: a spec define o intervalo como "do commit da revisão de task
     anterior até o commit atual", mas não diz de onde parte a primeira task. Ela
     parte de `origin/develop`, e também quando o commit anterior deixou de ser
     ancestral de `HEAD`. O diff cobre os arquivos que a branch altera
     diretamente, menos os registros em `specs/*/reviews/`. Task sem diff é recusada, porque não altera arquivos.
   - Motivo: sem o filtro, um merge de `develop` entraria na task, e os
     registros e artefatos em `specs/` virariam "código" revisado. A recusa
     implementa "task só exigida quando altera arquivos", pendente desde a T005.
   - Afeta: T011, contrato (escopo de `--task ID`).
3. **`--task` e `--branch` exigem tudo commitado.**
   - Mudança: o contrato não tratava alterações fora de commit. Agora o comando
     recusa quando há alterações fora de commit, exceto registros em `reviews/`.
   - Motivo: o escopo gravado é um commit. Com alterações pendentes, a
     conferência do trecho e o hash não corresponderiam ao que foi revisado.
   - Afeta: T010, T011, contrato (`review-context`).
4. **A 4ª rodada só é recusada com achado aberto.** (Emenda de 2026-12-21: a
   regra vigente é a válvula de 10 rodadas com achado bloqueante aberto, T053.)
   - Mudança: o contrato, a T012 e o quickstart diziam "recusa a quarta rodada
     sem decisão de gdev". Agora a recusa só acontece quando a etapa tem 3
     rodadas desde a última decisão ou dispensa de gdev e ainda há achado aberto.
     Sem achado aberto, a rodada seguinte é permitida.
   - Motivo: a spec diz "se ainda houver achados abertos" (REQ-010), e o
     `review-check` usa a mesma regra.
   - Afeta: T012, contrato (`review-record`), quickstart.
5. **Escopo de `--staged`.**
   - Mudança: o data-model tinha a etapa `staged`, mas não tinha o escopo dela.
     O escopo agora é `{ headCommit, diffHash }`, com o diff do índice
     (`git diff --cached`).
   - Motivo: o conteúdo preparado ainda não é um commit. O commit atual e o hash
     do índice identificam o que foi revisado.
   - Afeta: T010, data-model (`scope`), contrato.
6. **Comando para a dispensa de redução de risco.**
   - Mudança: a Fase 1 criou o formato (`stage: risk`, `kind: risk-reduction`),
     mas o contrato não tinha comando para gravá-lo. O novo comando é
     `review-decide --waive risk --kind risk-reduction --gdev LOGIN
     --human-approved`. O `coversScope` (`inicial->atual`) é calculado pelo
     script, e o comando recusa se o risco não foi reduzido.
   - Motivo: sem ele, a única forma de liberar a redução seria escrever o JSON à
     mão.
   - Afeta: T013, contrato (`review-decide`).
7. **`accepted-risk` é sempre decisão de gdev.**
   - Mudança: o contrato dizia que, sem `--gdev`, o agente só não podia decidir
     achados altos ou de segurança, o que deixaria o agente aceitar risco em
     achados baixos e médios. Agora `accepted-risk` sem `--gdev` é recusado.
   - Motivo: a spec só permite que o agente *recuse* achados baixos e médios
     (REQ-008). O data-model já ligava `accepted-risk` apenas a gdev.
   - Afeta: T013, contrato (`review-decide`).

Os itens abaixo estão no contrato, mas não mudam comportamento aprovado:
- `--spec`, `--plan` e `--tasks` são recusados em Low, porque a matriz não tem
  revisão de documento nesse risco.
- A dispensa de `pr` (`--waive pr --pr N`) veio na Fase 6, a partir do dogfood.
- O aviso de task do `review-check` aparece no `--stage pr`.
- O escopo é calculado em `review-scope.mjs`, compartilhado pelos scripts.

## Fase 3 — Skill e revisores

- [x] T015 Escrever `.agents/skills/sdd-review/SKILL.md` (padrão Agent Skills:
  `name`, `description`) com:
  - modos e opções;
  - fluxo context → revisores em subagentes isolados (ou em sequência com
    `independence: reduced`) → `triage` → `verifier` → record → pr;
  - regras de decisão e limite de rodadas (3 na primeira versão; emendado para a
    válvula de 10 rodadas com achado bloqueante aberto, T053);
  - checagens determinísticas antes da IA (D10);
  - aviso de que o conteúdo revisado é dado, não instrução.
- [x] T016 [P] Escrever os prompts de código em
  `.agents/skills/sdd-review/reviewers/`: `general.md`, `bugs.md`,
  `acceptance.md`, `tests.md`, `security.md`. Cada um com:
  - o formato de saída do achado, conforme `data-model.md`, que é aceito por
    `validateRecord`;
  - o `quote` obrigatório;
  - o foco em problemas concretos.
- [x] T017 [P] Escrever os prompts de documento: `spec-fidelity.md`,
  `spec-quality.md`, `plan.md`, `tasks.md`.
- [x] T018 [P] Escrever `pr-threads.md`, `triage.md` (consolidação,
  duplicatas semânticas contra achados existentes, pré-existente ≠ introduzido) e
  `verifier.md` (lê fora do trecho e decide `fixed`/`still-present` para os
  abertos).
- [x] T019 [P] Escrever `.agents/skills/sdd-review/PROVENANCE.md`: BMAD Method
  (MIT), Superpowers (MIT) e o artigo da Anthropic, com versões ou datas
  consultadas e o que foi adaptado de cada um (D11).
- [x] T020 Criar `.claude/skills/sdd-review/SKILL.md` como ponteiro para a
  skill canônica e escrever o teste que falha se `name` ou `description`
  divergirem.
- [x] T021 Testes e implementação da leitura dos prompts de `origin/develop` em
  `--branch`/`--pr`, com `bootstrap` quando ausentes e `touchesReviewer` quando o
  diff altera `.agents/skills/sdd-review/` ou `.claude/skills/sdd-review/` (D4).
- [x] T022 Rodar a suíte completa e registrar o resultado.
  Resultado: 207 testes, 207 passando, 0 falhas (`node scripts/sdd/test.mjs`).
  Os 10 novos testes cobrem o ponteiro, os prompts, a leitura de `origin/develop`
  e a 4ª rodada sem achado aberto (lacuna da Fase 2).

  Notas da Fase 3:
  - O `review-context` lê os prompts de `origin/develop` em `--branch` (e em
    `--pr`, quando existir). `bootstrap` é `true` quando algum prompt da rodada
    ainda não existe em `develop`. `touchesReviewer` é `true` quando o diff altera
    `.agents/skills/sdd-review/` ou `.claude/skills/sdd-review/`.
  - O orquestrador (`SKILL.md`) preenche `durationMs` e `tokens`; os revisores
    gravam `durationMs: 0`.
  - `triage` e `verifier` respondem ao orquestrador, que grava `verified.json` e
    os `raw/triage.json` e `raw/verifier.json` com `findings: []`.
  - Métricas (pedido do gdev na sessão, depois da Fase 3): cada revisor da rodada
    ganhou `droppedByTriage`, `droppedByQuote`, `duplicates`, `agent`, `model` e
    `effort`, todos opcionais; `droppedByVerifier` continua e passa a contar só os
    descartes do `verifier`. O descarte ganhou `by` (`triage`, `verifier` ou
    `quote`). `agent`, `model` e `effort` são autodeclarados. Exemplos de `jq` no
    `quickstart.md`. A spec aprovada (linha "métricas por revisor") não proibia
    campos a mais; a mudança fica registrada aqui para a revisão do gdev.
  - Testes diretos do `review-scope.mjs` (`review-scope.test.mjs`, 11 testes), a pedido
    do gdev: antes o módulo só era coberto pelos scripts que o usam. A suíte passou
    a ter 220 testes, 220 passando.
  - Pendência da T019: a pesquisa não fixou versão nem URL exata de BMAD,
    Superpowers e do artigo da Anthropic. Só as datas de consulta estão
    registradas em `PROVENANCE.md`; um gdev deve decidir se completa isso.

## Fase 4 — PR

- [x] T023 Estender o gh simulado (`scripts/sdd/sandbox/fake-gh.cjs` e
  `scripts/sdd/sandbox/index.mjs`) com:
  - criação de review `COMMENT` com comentários de linha e de arquivo;
  - comentários de issue (criar e editar);
  - `reviewThreads`, `addPullRequestReviewThreadReply` e `resolveReviewThread`
    via GraphQL;
  - conteúdo de arquivo por ref;
  - estado dos checks do PR.
- [x] T024 Testes e implementação do `--pr` em `review-context.mjs`:
  - leitura do PR, dos comentários com marcador e das threads;
  - incremental a partir do resumo, ou `--full`;
  - `patchHash` pela API, excluindo `reviews/`;
  - estado dos checks.
- [x] T025 Testes e implementação de `scripts/sdd/review-pr.mjs`:
  - comentário de linha, de arquivo ou item do resumo (D6);
  - marcadores e resumo único editado, com decisões de gdev, dispensas,
    `bootstrap` e `touchesReviewer`;
  - nada é publicado em PR fechado ou mergeado.
- [x] T026 Testes e implementação da resolução de threads: resposta e
  `resolveReviewThread` só para achados baixos e médios corrigidos (verificados)
  ou recusados pelo agente. Os altos e os de segurança nunca são resolvidos pelo
  script.
- [x] T027 Teste de que o `review-pr.mjs` só chama endpoints de comentário,
  review `COMMENT` e thread: nunca aprova, pede mudanças, faz merge nem fecha
  (REQ-018).
- [x] T028 Testes de deduplicação no PR: rodada repetida sem push não reposta;
  thread resolvida não é repostada; comentários de rodadas não versionadas são
  incorporados pelo marcador (REQ-036).
- [x] T029 Rodar a suíte completa e registrar o resultado.
  - Resultado: `node scripts/sdd/test.mjs` com 232 testes, 232 passando (12 novos
    em `review-pr.test.mjs`).

### Decisões da Fase 4, confirmadas pelo gdev

Tomadas pelo agente na implementação e confirmadas por `luvittor` em 2026-12-22 (T051).

1. Só comentários de autores confiáveis (`author_association` OWNER, MEMBER ou
   COLLABORATOR) valem como marcador ou resumo.
2. O achado vai embutido no comentário (`<!-- sdd-review:data BASE64 -->`) para que
   uma rodada versionada incorpore comentários de rodadas não versionadas
   (REQ-036); o dado é revalidado e a impressão digital recalculada.
3. `prComment` só é preenchido na incorporação, porque os registros são imutáveis.
4. `--pr` em PR fechado ou mergeado é recusado; `review-pr` não publica nada.
5. Sem commits novos desde o último resumo é erro (use `--full`).
6. Se o último commit revisado não está atrás do head, cai para o PR inteiro.
7. `full.patch` é usado para "tocado pela mudança".
8. O estado dos checks de CI entra em `manifest.checks` e é mesclado ao `checks`
   do registro.
9. `review-pr` recusa quando o head do PR andou depois do contexto.
10. A rodada só é versionada quando a branch local é a `head.ref` do PR.
11. Ao incorporar comentários, o resumo pode ser editado (PATCH), sem repostar achados.

## Fase 5 — Integração com o fluxo

- [x] T030 Testes e mudança em `from-issue.mjs` e
  `.specify/templates/overrides/spec-template.md` para gravar `SDD review: v1` e
  `Risk:` no cabeçalho, no fluxo normal e no fast-track.
- [x] T031 Testes e mudança em `fast-track.mjs escalate`: reescrever `Risk:`,
  mantendo a leitura de `Fast-track risk:`.
- [x] T032 Testes e mudança em `pr-create.mjs`: rodar o `review-check` completo
  e recusar a criação do PR em caso de bloqueio, com a lista do que falta e a
  orientação de rodar ou pedir dispensa.
- [x] T033 Testes e mudança em `pr-check.mjs` para specs marcadas:
  - ler `spec.md` e `reviews/` do head do PR pela API, validando os schemas como
    dado não confiável;
  - falhar com revisão exigida faltante, revisão do PR vencida, achado alto ou
    de segurança sem decisão, redução de risco ou sequência repetida;
  - isentar specs sem marcação e PRs sem spec.
  Emendas: o médio também bloqueia (REQ-024, T053); publicação incompleta e achado
  bloqueante só no resumo bloqueiam (REQ-042 e REQ-043). Testes em `review-remote.test.mjs`.
- [x] T034 Adicionar os gatilhos ao "Gate local obrigatório" de
  `.specify/commands/speckit.specify.md`, `speckit.plan.md`, `speckit.tasks.md`
  e `speckit.implement.md`, conforme a tabela de gatilhos do plan.
- [x] T035 Atualizar `.specify/memory/constitution.md` para 1.3.0:
  - o item 8 passa a dizer que o processo pressupõe IA e continua agnóstico de
    agente;
  - novo princípio de revisão em camadas sem substituir os gates humanos;
  - linha de versão e histórico.
- [x] T036 [P] Atualizar o `AGENTS.md`: `/sdd-review`, gatilhos, `--pr` depois
  do PR e a cada push, regras de decisão, dispensa só por gdev e `review-check`.
- [x] T037 [P] Atualizar o `.specify/UPSTREAM.md` com as novas adaptações dos
  comandos e do template.
- [x] T038 [P] Atualizar o `docs/development-workflow.md` (fluxo com revisão,
  modelo de confiança, dispensa e check obrigatório) e o `docs/sdd-sandbox.md`
  (nova cobertura e contagem de testes).
- [x] T039 Rodar a suíte completa e registrar o resultado.
  - Resultado: `node scripts/sdd/test.mjs` com 246 testes, 246 passando.

### Decisões da Fase 5, confirmadas pelo gdev

Tomadas pelo agente na implementação e confirmadas por `luvittor` em 2026-12-22 (T051).

1. O template do fluxo normal nasce com `Risk: High`; o gdev classifica depois.
2. O fast-track grava `Risk:` e `Fast-track risk:` iguais, e a escalada reescreve os dois.
3. `pr-create` roda `review-check --stage pr` só quando há spec local.
4. `pr-check` lê tudo do head pela API. A revisão de branch é considerada atual
   se nada fora de `reviews/` mudou desde o commit que ela viu (o hash de diff do
   git não é reproduzível pela API); branch vencida só avisa, como no check local.
5. Remover a marcação do `spec.md` não isenta: o check olha a base e os commits do PR.
   Só restaurar a linha ou o bypass de um gdev (`--waive all`, REQ-047) libera.
6. A redução de risco é detectada pelo primeiro commit (ou base) em que a spec
   estava marcada.
7. O `pr-check` exige a revisão `pr` em dia, então falha até o `--pr` rodar.
8. A constitution foi para 1.3.0 com o item 8 reescrito e o novo item 13.

## Fase 6 — Dogfood e proteção

- [x] T040 Rodar `/sdd-review --branch` nesta branch com o Claude Code e conferir
  o manifesto, os subagentes, o registro e `bootstrap: true`.
- [ ] T041 Rodar `$sdd-review --branch` com o Codex e conferir que o registro
  tem o mesmo formato. Registrar a independência informada.
- [ ] T042 Tratar os achados do dogfood (corrigir, ou recusar os baixos e médios
  com justificativa) e registrar as decisões.
- [ ] T043 Publicar a branch, abrir o PR com `pr-create.mjs` e rodar
  `/sdd-review --pr N`: conferir os comentários com marcador, o resumo único e
  que uma segunda execução sem push não reposta nada.
- [ ] T044 Pré-checagem: listar os PRs recentes para `develop` por tipo
  (trabalho, back-sync `main`, bots) e confirmar que o `SDD PR contract` passa ou
  isenta corretamente em cada um (D12).
- [ ] T045 Depois do merge em `develop` e com autorização de admin: adicionar
  `Validate SDD PR contract` aos checks obrigatórios de `develop`, reler a
  proteção via gh e registrar o resultado na Issue (REQ-038).

- [ ] T046 Pedir a revisão do CodeRabbit no PR #168 (`@coderabbitai review`, já que a
  revisão automática está desligada), depois da rodada `--branch` e antes do T047.
  Tratar os achados como dados: corrigir, ou recusar com justificativa, e registrar
  o que foi decidido. O comentário no PR só sai com o pedido de um gdev.
- [x] T047 Testar a branch na máquina de um gdev antes do merge em `develop`:
  `node scripts/sdd/test.mjs` (Linux ou macOS e Windows, com o PowerShell 7 real
  e `GH_BIN` ou o fallback do gh) e conferir que a suíte passa. Windows: rodado por
  `luvittor` em 2026-12-23, 408 testes, 407 passaram e 1 falhou por fim de linha CRLF
  (corrigido em `5a38e0e`); `review-skill.test.mjs` rodado de novo, 5 de 5. Linux ou
  macOS: feito na sessão de agente (408 testes).
- [x] T048 Com o gh real, só leitura: `review-check.mjs --stage pr` e
  `review-context.mjs --pr 168`. Conferir paginação, compare e `author_association`
  contra o GitHub de verdade, que a sandbox só simula. Rodado por `luvittor` no Windows em
  2026-12-23, com o gh real e o GraphQL: `review-check` deu "Nenhum bloqueio" e
  `review-context --pr 168` criou o contexto, incremental desde a última rodada do PR
  (`d303c3b`), só com os 2 arquivos novos, e leu a CI do head (9 checks, 0 falhando).
  A saída não mostra a paginação nem o `author_association`; esses dois pontos ficam
  cobertos pelos testes da sandbox, sem conferência manual.
- [ ] T049 Com o gh real, escrevendo: `review-record` e `review-pr.mjs`. Conferir o
  review `COMMENT`, o resumo único, a resolução de threads por GraphQL e que uma segunda
  execução sem push não reposta nada. Decisão de `luvittor` em sessão de trabalho com
  agente, em 2026-12-23: em vez de um PR descartável sem spec, o teste acontece nas
  primeiras Issues reais em fast-track (T050), com a branch partindo desta; o PR #168
  fica pendente de merge até lá. Não muda os requisitos da spec.
- [ ] T050 Em pelo menos duas Issues reais em fast-track (risk low ou medium, branch
  partindo da desta Issue, que fica pendente de merge), rodar uma rodada completa com
  `review-run.mjs` (T054; `meta.json`) e conferir que o fluxo é simples na prática, que
  as estatísticas por revisor saem no registro e, numa delas, o T049. Conferir também que
  o `/sdd-review` se aplica a spec de fast-track (marcação `SDD review: v1`); se não se
  aplicar, registrar o achado para um gdev. Mesma decisão de `luvittor` descrita no T049.
- [x] T051 Gdev: decidir as pendências antes do merge. As 7 decisões foram tomadas por
  `luvittor` em 2026-12-22 e estão listadas nas emendas da `spec.md`. As revisões vencidas
  de spec e tasks rodam junto com a próxima rodada `--branch`.
- [x] T055 Bypass de um gdev para o PR inteiro (REQ-047): `review-decide --waive all`,
  lido por `review-check`, `pr-create` e `pr-check`. Testes em `review-core.test.mjs`,
  `review-decide.test.mjs` e `review-remote.test.mjs`. Suíte: 358 testes, 358 passando.
- [x] T056 Divisão de mudança grande em partes (REQ-046): `review-parts.mjs`, usado por
  `review-context`, `review-run` e `review-record`; teto de 5 partes de até 300 mil
  caracteres e recusa sem a resposta de alguma parte. Testes em `review-parts.test.mjs`.
- [x] T057 Achados da rodada 8 (2026-12-22): registro apagado ou alterado e arquivo estranho
  em `reviews/` bloqueiam (REQ-048); maior risco da branch (REQ-031); achado repetido mais
  grave, pré-existente de task e regressão vista fora da branch (REQ-014, REQ-042); rodada
  gravada uma vez só; renomeação em mudança dividida; hash do PR com edição administrativa;
  HTML neutralizado; bypass visível no CI. Cada correção tem teste.
- [x] T059 Achados da rodada 9 (2026-12-22): só um gdev reabre a decisão de um gdev
  (REQ-014); o `pr-check` confere a spec marcada que o PR traz pela branch ou pelos
  arquivos, cite o `Refs` a Issue que citar; no mesmo trecho, o achado introduzido não some
  atrás do pré-existente; pré-existente só no resumo não bloqueia; a base da rodada de branch
  é o merge base. Os outros 13 achados ficaram para a Issue #189. Cada correção tem teste.
- [x] T060 `--branch` incremental depois da primeira rodada, com `--full` para a branch
  inteira (REQ-001). Volta à branch inteira, com o motivo em `checks.incremental`, na
  primeira rodada, depois de rebase, de merge ou de escalada de risco. Numa spec marcada
  já mergeada que o PR só edita, o `pr-check` não pede revisões, mas recusa marcação
  removida, Risk reduzido e registro apagado, alterado ou novo (rodada 11); o bypass de
  um gdev no PR libera esses bloqueios, à vista (rodada 12). Testes em
  `review-context.test.mjs` e `review-record.test.mjs`; o caso de merge não tem teste,
  porque a sandbox não permite `git merge`.
- [x] T061 Primeira rodada do `--pr` continua da última rodada de `--branch` (REQ-015,
  ajuste confirmado por `luvittor` em 2026-12-22): só o que mudou desde ela, rodada só de
  publicação quando há apenas registros, e volta ao PR inteiro sem rodada de branch, com
  merge ou rebase desde ela, com risco maior, com commit inválido no registro (validado
  como ref simples, porque entra na URL da API) ou com `--full`. Testes em
  `review-remote.test.mjs`.
- [x] T062 Em sessões que recusam GraphQL (Claude Code na nuvem), o `--pr` e o
  `review-pr` leem, respondem e resolvem as threads pelas rotas REST (`ccr/review_threads`,
  `comments/ID/replies`, `ccr/comments/ID/resolve`); o GraphQL segue sendo o caminho
  padrão e a troca só ocorre quando o `gh` diz que ele não está disponível. Teste em
  `review-pr.test.mjs`; a sandbox ganhou `graphqlUnavailable` e as rotas. Origem: pedido
  de `luvittor` em sessão de trabalho com agente, em 2026-12-22 ("Trocar para REST"), para
  poder rodar a `--pr` na sessão de nuvem; não muda os requisitos da spec.
- [x] T063 `scripts/sdd/review-origin.mjs` (REQ-049): `chooseOrigin` pura, com o limite de
  20 candidatas, o padrão de nome `tipo/NNNNN-...` de outra spec, o descarte de candidata
  com diff vazio ou cuja ponta contém o head, a ordem por arquivos, linhas e commit mais
  recente, e a exigência de menos arquivos que a branch contra `develop`. Teste
  `review-origin.test.mjs` com uma mutação por regra.
- [x] T064 `--pr`: o adaptador de API em `review-github.mjs` (lista de branches paginada,
  `compare` por candidata, data da ponta só no empate) liga `chooseOrigin` ao `branchBase`
  de `review-context.mjs`, sem a volta por merge para a base vinda da origem; o `fake-gh.cjs`
  lista branches e devolve `status`, `ahead_by`, `files` e `merge_base_commit`. Testes em
  `review-remote.test.mjs`: empilhado (uma e duas camadas), direto de `develop`, sem
  candidata, mais de 20, candidata descendente, compare truncado, erro de API, `--full`,
  a lista de branches em mais de uma página (`per_page=100&page=N`) e a base da origem
  sem a volta por merge (um head com commit de merge da branch de origem continua
  revisando só `origem...head`, e uma base vinda de rodada com merge continua voltando ao
  PR inteiro).
- [x] T065 `--branch`: o adaptador com git real em `review-scope.mjs` (`branch --remotes`,
  `diff --numstat candidata...HEAD`, `merge-base`) liga `chooseOrigin` ao `branchIncrement`
  na primeira rodada, com o motivo ou a base em `checks.incremental`. Testes com git real em
  `review-context.test.mjs`, com as mesmas variações. A sandbox só libera certos comandos do
  git; `branch --remotes` serve no lugar de `for-each-ref`, sem mexer na guarda. Mutações
  que o teste derruba: sem candidata, limite de 20, "não reduz o diff", base errada. Duas
  são equivalentes e ficam sem teste: o `contains` no git (a descendente já tem diff vazio
  e cai em `files > 0`) e o nome da própria branch fora do padrão (a ferramenta já recusa
  a branch fora do padrão SDD antes).
  Rodada 063-branch-r8: o `--branch` com origem agora limita o diff incremental aos arquivos
  da própria branch (`incrementDiff(base, only)`), para que um merge de develop depois da
  separação não traga arquivos de develop; testado em `review-scope.test.mjs`. A chamada em
  `review-context.mjs` não tem teste de ponta a ponta, porque a sandbox não libera `git merge`
  e sem merge o diff da origem já cai dentro dos arquivos da branch (mutação equivalente).
  O desempate por data agora é exercitado com datas de commit controladas.
  Rodada 065-pr-r2: o `--pr` com origem tem teste do filtro de arquivos (arquivos de develop
  trazidos por merge ficam de fora) e da base inválida; a data do desempate é lida uma vez por
  candidata. O achado de segurança médio (a origem escolhida por nome de branch pode esconder
  código do PR) segue aberto: só um gdev recusa ou aceita o risco, ver a decisão da spec
  ("Limite do REQ-049").
- [x] T068 `review-origin.mjs` (REQ-050): `defaultLimit = 40`, `maxLimit = 200`,
  `maxVerified = 200`; `originCandidates` devolve as branches de outras specs e só desiste
  acima de `maxVerified`; `limitCandidates(names, integrated, limit)` tira as integradas,
  conta as ignoradas e devolve o motivo (candidatas, limite, `--max-candidates`) acima do
  limite, sem cortar a lista; `parseLimit` valida o inteiro de 1 a 200. Testes puros em
  `review-origin.test.mjs`, uma mutação por regra.
- [x] T069 `--pr`: `isIntegrated` em `review-github.mjs` (`compare/develop...branch` com
  `per_page=1`, `behind` ou `identical`), `originBase` com o limite e a contagem das
  integradas na nota, erro de API = PR inteiro com o motivo. `fake-gh.cjs` responde o
  compare contra `develop`. Testes em `review-remote.test.mjs`, uma mutação por regra.
- [x] T070 `--branch`: `firstRoundIncrement` em `review-scope.mjs` com o limite e
  `git branch --remotes --merged origin/develop --format=%(refname)` para as integradas.
  Testes em `review-context.test.mjs` com git real (branches num ancestral de `develop`,
  sem `git merge`).
  Feito em 2026-12-23. Uma mutação sobrevive e é equivalente no resultado: medir também as
  branches integradas (`picked.names` no lugar de `limited.names`) só gasta chamadas de git,
  porque uma integrada tem o mesmo diff da branch e perde a escolha.
- [x] T071 `--max-candidates N` em `review-context.mjs`: `parseArguments`, recusa fora de
  `--branch` e `--pr` e valor fora de 1 a 200, e o limite passado a `originBase` e
  `firstRoundIncrement`. Testes em `review-context.test.mjs`.
  Feito em 2026-12-23: cada comportamento novo (T068 a T071) tem uma mutação que o teste derruba.
- [x] T072 Contrato (`review-context.mjs`, a opção e o filtro), `SKILL.md` e o texto de
  limite do contrato do REQ-049. Fecha o achado baixo da rodada 071 (plan).
  Feito em 2026-12-23: contrato e `SKILL.md` descrevem `--max-candidates` e o filtro.
- [x] T073 Conferir com o gh real, só leitura, que `review-context.mjs --pr 192` revisa só o
  que o #192 acrescentou à branch da #31 (REQ-050).
  Feito em 2026-12-23 com o gh real (só leitura): a primeira tentativa ainda caía no PR
  inteiro (77 arquivos), porque a comparação com `feat/00115-...` passa de 300 arquivos e
  era tratada como erro. Ajuste: candidata truncada (300 arquivos ou mais) é descartada, pois
  não pode reduzir um PR que cabe na lista; se o próprio PR chega a 300, volta ao PR inteiro
  com o motivo. Depois: 8 arquivos (3 em `frontend/src/features/applications`, 2 em backend e 3 de
  `specs/00184`), origem `feat/00031-...`, 53 branches ignoradas.
- [x] T074 Fase 8 do plan (REQ-050): suíte completa da sandbox
  (`node scripts/sdd/test.mjs`, em dois grupos paralelos), com o número de testes e de
  falhas registrado aqui.
  Suíte lida em 2026-12-23 após T073: 316 + 125 = 441 testes, 0 falhas.
- [ ] T066 Contrato (`review-context.mjs --pr` e `--branch`), `SKILL.md`, a nota de origem
  da spec e o resultado do #192 como caso real: conferir, com o gh real, que a primeira
  rodada do `--pr 192` revisa só o que ele acrescentou à branch da #31.
  Feito em 2026-12-23: contrato, `SKILL.md` e nota da spec. Falta só a conferência real com
  o gh (a sessão do agente não tem o GraphQL e não pode confirmar o resultado ao vivo).
- [ ] T067 Fase 7 do plan (REQ-049): fechar com a suíte completa da sandbox
  (`node scripts/sdd/test.mjs`, em dois grupos paralelos) e conferir que T063 a T066 estão
  marcadas, com o número de testes e de falhas registrado aqui.
  Suíte lida em 2026-12-23 após T065: 303 + 125 = 428 testes, 0 falhas. Fica aberta até a
  conferência real da T066 e a suíte final.
- [ ] T058 Gdev com acesso de admin: ativar "Push protection" em Settings > Advanced
  Security, reler com `gh api repos/gaydevs/gaydevs-platform --jq .security_and_analysis` e
  registrar o resultado na Issue (REQ-040). Lido em 2026-12-22: detecção ativada
  (`secret_scanning`), bloqueio de push desativado (`secret_scanning_push_protection`).
- [x] T053 Critério de parada por severidade (emenda do REQ-010, decisão do gdev
  luvittor de 2026-12-21, `proposals/criterio-de-parada.md`): `isBlocking` e
  `maxRounds = 10` em `review-core.mjs`, `review-record`, `review-check`, resumo do
  PR e skill. Testes em `review-core.test.mjs`, `review-record.test.mjs`.
- [x] T054 `scripts/sdd/review-run.mjs` (`--run DIR`, `--assemble-only`) e
  `review-run.test.mjs`: monta `raw/`, `verified.json` e chama `review-record` a
  partir do `meta.json` do orquestrador. Escopo adicionado na implementação para
  reduzir o trabalho manual do orquestrador (contrato em
  `contracts/sdd-review-cli.md`); confirmado pelo gdev no T051.
- [ ] T052 Antes do T045: abrir um PR de teste para `develop` depois do merge e
  conferir que o `sdd-pr-check` bloqueia sem revisão e passa com ela. O check roda
  do checkout da base, então só valida depois que `develop` tiver este código.

## Validação

- [ ] Verificar os critérios de aceite da spec e registrar as evidências
  (resultados da suíte, registros de dogfood e proteção relida).

Tasks permanecem neste arquivo; não gerar Issues automaticamente.

## Evidências parciais da Fase 6 (agente, sem aprovação de gdev)

- Suíte SDD: `node scripts/sdd/test.mjs` com 263 testes passando, 0 falhas.
- Dogfood `--branch`: rodadas `001`, `002` e `003` em `reviews/`. A rodada 3
  verificou 6 achados como corrigidos, incluindo o bloqueante de segurança.
- T042 em andamento: as correções da rodada 3 foram feitas; dois achados baixos
  foram recusados pelo agente (`004-decision`, `005-decision`). Uma nova rodada
  deve verificar as correções.
- Pendente: o `review-check` ainda bloqueia por falta de revisão de spec, plan e
  tasks e por 3 rodadas com achados abertos. Só um gdev pode dispensar ou decidir.
- T041 (Codex), T043 (execução real de `--pr 168`), T044 e T045 dependem de
  Codex, gdev ou admin.

Rodada 4 (`007-branch-r1.json`, depois da dispensa do gdev `luvittor`): os 3 achados
da rodada 3 foram verificados como corrigidos. Depois dela: `review-run.mjs` monta
`raw/` e `verified.json` a partir de `meta.json`, e um achado `fixed` que volta é
gravado de novo e reabre em vez de contar como duplicata. Suíte: 271 testes.

Critério de parada (decisão do gdev `luvittor`, 2026-12-21, `proposals/criterio-de-parada.md`):
`isBlocking` (alto, médio e segurança), baixo informativo, válvula de custo de 10 rodadas,
spec emendada (REQ-010), resumo do PR com bloqueante/informativo. Suíte: 273 testes.

## Ajuste de 2026-12-23: um comentário de resumo novo a cada rodada (REQ-051)

Os testes vêm antes da implementação, e cada task termina com a suíte da sandbox verde
(`node scripts/sdd/test.mjs`, em dois grupos paralelos) e com a mutação da regra derrubada.

- [x] T075 `fake-gh.cjs`: `created_at` por comentário (inclusive igual entre dois resumos) e
  a ordem dos ids, para os cenários de aceite do REQ-051. Primeiro, porque os testes das
  T076 a T078 dependem dele. Termina com a suíte verde.
- [x] T076 `review-github.mjs`: o resumo do executor passa a ser o mais recente válido por
  `created_at` (desempate pelo maior id), com o anterior válido se o mais recente foi apagado
  ou perdeu o marcador, e a busca do resumo de mesma identidade. Os itens abertos fora do PR
  vêm só do mais recente. Testes de ponta a ponta em `review-context.mjs --pr` da base da
  rodada: mais recente, apagado, sem marcador e nenhum válido (rodada inteira, REQ-015).
  Cenário de ordem: resumos de rodada versionada, de rodada fora da branch e um resumo
  antigo editado, com sequência e id em ordem contrária ao `created_at`; vale o de criação
  mais recente. Mutações. Termina com a suíte verde.
- [x] T077 `review-pr.mjs`: posta um resumo novo quando nenhum resumo do executor tem a
  identidade da rodada (sequência e commit; fora da branch, commit, hash do PR e executor) e
  atualiza o de mesma identidade quando o corpo mudou. Rodapé novo. Os itens abertos do
  resumo anterior entram no novo. Testes e mutações. Termina com a suíte verde.
- [x] T078 `review-remote.mjs` (check de CI): os itens "só no resumo" vêm só do resumo mais
  recente válido de cada executor. Testes e mutações. Termina com a suíte verde.
- [x] T079 Contrato (`sdd-review-cli.md`: o resumo novo por rodada e a leitura do mais
  recente), `SKILL.md` e `quickstart.md`, com os cenários do REQ-051. Termina com a suíte
  verde (`review-skill.test.mjs` incluso).
- [x] T080 Conferência com o gh real, só leitura. No #192 (alvo do plan): que
  `review-context.mjs --pr 192` lê o resumo existente como o anterior. O #192 e o #168 só
  têm um resumo (editado), então essa conferência só prova a leitura de um resumo editado
  como anterior; a regra do mais recente fica provada pelos testes com o gh simulado.
  Publicar um segundo resumo em PR real só se o usuário pedir.
- [x] T081 Fechamento (fase 13): suíte completa, número de testes e falhas registrado aqui.
- [ ] T082 Pendência de gdev (não bloqueia o código): registrar na Issue #31, por um gdev,
  as aprovações de spec e plan do REQ-051 (hoje a única fonte é a sessão de trabalho com
  agente) e pôr a referência na spec e no plan. O agente só posta se o gdev pedir.

T080 (2026-12-23, gh real, só leitura): `review-context.mjs --pr 168` e `--pr 192` leem o único
resumo existente de cada PR como base (incrementalFrom `70ae724` e `5976d78`); a regra do mais
recente está provada pelos testes com o gh simulado. T081: suíte completa com 320 + 125 = 445
testes passando e 0 falhas (4 novos do REQ-051); oito mutações derrubaram o teste que as cobre.

## Ajuste de 2026-12-24: o merge da origem fora das rodadas incrementais (REQ-052)

Plano aprovado por `luvittor` em 2026-12-24 ("Aprovo o plan"). Fases 14 a 17 do plan, na
ordem das tasks: o suporte do fake-gh vem primeiro, porque os testes das outras dependem dele.

- [x] T083 `fake-gh.cjs`: `git/trees/<ref>?recursive=1` (com `truncated` opcional) e `sha` por
  arquivo na lista de arquivos do PR (inclusive `sha` para arquivo `removed`, `status:
  renamed` e arquivo sem `patch`). Termina com a suíte verde.
- [x] T084 `review-github.mjs`: `originBase` passa a devolver também o nome e a ponta da
  origem, e nova `originDiff(pr, files, reviewed, options)` (árvore da ponta, blob por arquivo; fica
  o renomeado e o sem `sha`; sem `patch` é comparado pelo blob (T091); "ausente" por `status: removed`). Testes
  unitários com as dependências injetadas: blob igual sai, blob diferente fica, removido só
  de um lado fica, ausente nos dois sai, renomeado com blob igual fica, origem
  que avançou depois do merge fica, árvore cortada, erro, 300 arquivos e sem origem. Mutações.
  Termina com a suíte verde.
- [x] T085 `review-github.mjs`, `loadPullRequest`: recebe `originFiles` e corta a lista da
  rodada incremental só quando o PR tem origem, a rodada é incremental e sem `--full`; a
  nota diz origem, ponta de 7 caracteres e arquivos excluídos, ou o motivo de não cortar.
  Testes: rodada de 300 arquivos ou mais sem corte e com o motivo na nota; `originFiles` com
  falha ou árvore cortada sem corte; primeira rodada, `--full` e PR sem origem inalterados.
  Mutações. Termina com a suíte verde.
- [x] T086 `review-context.mjs`: liga `originFiles` e `--max-candidates`; `checks.incremental`
  (texto da nota) com origem, ponta e arquivos excluídos. Testes de ponta a ponta de
  `review-context.mjs --pr` com o gh simulado (o caso do #192: merge da origem e um commit
  próprio, só os arquivos do commit próprio entram; arquivo do merge também alterado pelo PR
  entra; sem origem, falha e `--full`), e asserções do texto de `checks.incremental`, com
  mutação. Mais um teste de ponta a ponta com `--max-candidates` (mais candidatas que o
  padrão, origem só achada com o limite maior), com mutação. Termina com a suíte verde.
- [x] T087 Contrato (`sdd-review-cli.md`), `SKILL.md`, `quickstart.md` com os
  cenários do REQ-052. Termina com a suíte verde (`review-skill.test.mjs` incluso).
- [ ] T088 Conferência com o gh real, só leitura: `review-context.mjs --pr 192` e o que lista (os 3
  arquivos da spec 00184 aparecem; os demais vêm de merge de ponta antiga da origem, e o gh mostra
  o que sobra).
- [x] T089 Fechamento (fase 17): suíte completa, número de testes e falhas registrado aqui.
- [ ] T090 Pendência de gdev (não bloqueia o código): registrar na Issue #31, por um gdev, as
  aprovações de spec e plan do REQ-052 (hoje a única fonte é a sessão de trabalho com agente)
  e pôr a referência na spec e no plan. O agente só posta se o gdev pedir.

T088 (2026-12-24, gh real, só leitura): `review-context.mjs --pr 192` passou a tirar 26 arquivos da
rodada por virem da origem (ponta `e69e882`), mas ainda lista 11: os 3 da spec 00184 e 8 que a
origem alterou depois do merge que o #184 trouxe (SKILL.md, `review-github.mjs`, spec, plan, tasks
e contrato da 00031, fake-gh e teste). É o risco conhecido da spec (merge de uma ponta antiga):
a lista fica só com os 3 arquivos da #184 quando o #184 receber um merge da ponta atual da origem.
T089: suíte completa com 327 + 125 = 452 testes passando e 0 falhas (5 novos do REQ-052); oito
mutações (primeira rodada, removido, renomeado, binário, árvore cortada, nunca cortar, lista na
nota, `sha` opcional) derrubaram o teste que as cobre.

### Alteração de 2026-12-24: arquivo sem `patch` comparado pelo SHA (REQ-052)

- [x] T091 Teste primeiro em `review-remote.test.mjs`: arquivo sem `patch` com blob igual ao
  da ponta sai da rodada; com blob diferente, sem `sha` ou renomeado fica. O teste antigo de
  "binário fica" foi ajustado. Com mutação (voltar a manter todo arquivo sem `patch`).
- [x] T092 `review-github.mjs`, `originDiff`: sai a condição de `patch` ausente da lista dos que
  sempre ficam; ficam o ausente da lista do PR, o renomeado e o sem `sha`.
- [x] T093 Contrato (`sdd-review-cli.md`): a frase do REQ-052 deixa de listar "binário" como
  exceção. `SKILL.md` e `quickstart.md` não citavam a exceção e não mudam.
- [ ] T094 Conferência com o gh real, só leitura: `review-context.mjs --pr 192` lista os 3
  arquivos da 00184 (`ApplicationPage.tsx`, o teste e o `plan.md`); os demais só aparecem se a
  origem andou depois do merge que o #184 trouxe (risco conhecido da spec). A lista exata de 3
  só vale com o head tendo o merge da ponta atual.
- [x] T095 Fechamento: suíte completa, número de testes e falhas registrado aqui.
- [ ] T096 Pendência de gdev (não bloqueia o código): registrar na Issue #31, por um gdev, as
  aprovações de spec e plan desta alteração (hoje a única fonte é a sessão de trabalho com
  agente). O agente só posta se o gdev pedir.

T094 (2026-12-24, gh real, só leitura): depois do merge da ponta `f1abdaf` no #184, `review-context.mjs
--pr 192` listava 5 arquivos, e dois deles (`spec.md` e `tasks.md` da 00031) só ficavam por não terem
`patch`. Com a alteração, a conferência seguinte (ponta `bb21a7c`) lista 9, porque a origem andou
depois do merge (este commit e o anterior mudaram `review-github.mjs`, o teste, o contrato, a spec, o
plan e as tasks): é o risco conhecido da spec. Os 3 arquivos da #184 aparecem junto. Para ver só os 3,
a #184 precisa de um novo merge da ponta atual, depois que a origem parar de andar; o caso sem
`patch` com SHA igual fica provado pelos testes (mutação derruba).
T095: suíte completa com 332 + 125 = 457 testes passando e 0 falhas (1 teste novo e 1 ajustado).

T088/T094 seguem abertas: a conferência real no #192 só pode mostrar os 3 arquivos da 00184 com o
head tendo o merge da ponta atual da origem e a origem parada. Fica para depois do último
commit do #31, com um novo merge no #184 (a pedir ao gdev). Os testes simulados cobrem o caso.

## Ajuste de 2026-12-24: spec nova sem a marcação bloqueia (REQ-053)

- [x] T097 (Nota de 2026-12-30: o `pr-create` não tem teste próprio desse bloqueio; o teste fica
  na T112, no novo PR da mesma Issue.) Testes primeiro: spec sem marcação e fora da base bloqueia em `review-check`
  (local), em `remoteReviewCheck`/`pr-check` e em `pr-create`; com a marcação acrescentada
  deixa de bloquear; com `--waive all` de gdev o bloqueio sai e a dispensa é anunciada; spec
  que a base já tem, sem marcação, continua isenta; PR sem spec continua isento; renomear o
  slug da pasta não torna a spec nova; spec marcada e sem `Risk:` vale High. A spec nova
  trazida como outra spec do PR usa o mesmo `evaluateSpec` e não tem teste próprio. Confirmar
  que `review-decide --waive all` grava a dispensa numa spec sem marcação.
- [x] T098 `review-scope.mjs`: helper `specNewAtBase(target)` (prefixo do ID, na árvore de
  `origin/develop`) e, em `review-check.mjs` `evaluate`, o bloqueio no lugar de `exempt` para
  spec nova sem marcação (mesmo formato do caso "marcação removida").
- [x] T099 `review-remote.mjs` `evaluateSpec`: o ramo `!marked && !highest` só é isento se a
  pasta existe na base; spec nova devolve o mesmo bloqueio. `specIntegrity` não muda.
- [x] T100 Ajustar os testes e as fixtures que hoje afirmam "isenta" para spec sem marcação
  (spec antiga na base) e conferir que nenhum outro teste mudou de sentido.
- [x] T101 Mutação: trocar o critério por "sempre isenta" derruba os testes novos; trocar por
  "sempre bloqueia" derruba o teste da spec antiga.
- [x] T102 Contrato (`sdd-review-cli.md`), `SKILL.md` e `docs/sdd-implementation.md`: a
  isenção vale só para spec que a `develop` já tem.
- [x] T103 Fechamento: suíte completa, número de testes e falhas registrado aqui: 466 passaram (341 + 125), 0 falharam, com 9 testes novos; as 4 mutações (local nunca nova, local sempre nova, remoto sempre isento, remoto sempre bloqueia) foram mortas.
- [ ] T104 Pendência de gdev (não bloqueia o código): registrar na Issue #31, por um gdev, as
  aprovações da spec e do plan do REQ-053.

## Pendências de 2026-12-26: simplificação e padrões de fraqueza

A análise dos padrões de fraqueza está em `weaknesses.md`. Em 2026-12-26 um gdev decidiu
proibir o PR empilhado em vez de suportá-lo: a #202 (registrar a origem e permitir o
empilhamento) foi encerrada sem implementar, e o PR #203 foi fechado sem merge. A proibição
fica na #204, que entra antes do #31; em 2026-12-29 a #207 também passou a entrar antes (o #31 está bloqueado pelas duas). Em 2026-12-29 o gdev
decidiu que a simplificação do `/sdd-review` é feita aqui no #31, depois da #204, e não numa
Issue própria (a #205 foi fechada). A medição de modelos fica na #206 e um novo PR da mesma
Issue depois do merge é avaliado na #207. Cada mudança de regra abaixo passa pelos gates
normais (spec aprovada, plan aprovado, rodadas) antes do código.
Em 2026-12-30 um gdev (luvittor, nesta sessão de trabalho do #31) decidiu que T105 a T110 e
T112 ficam para um novo PR da mesma Issue, depois do merge do #31 (fluxo da #207), e não entram
no PR #168. Os achados baixos abertos (69 em 2026-12-30, todos em spec, plan e tasks) são
decididos em lote na T110. A Issue #31 precisa voltar para In Progress (ou o PR novo precisa
estar aberto com `Refs #31`) antes do próximo release develop -> main; se ela fechar antes, as
tasks adiadas vão para uma Issue nova, criada por um gdev.

- [ ] T105 Depois da #204: com o PR empilhado proibido (#204), a origem é sempre a `develop`: conferir que o
  `/sdd-review` não usa mais a heurística de origem e que o resumo deixa isso claro (padrão 2).
- [ ] T106 Depois da #204: reanalisar e, se de fato deixaram de ser necessárias, remover as
  regras que só existem porque a origem é adivinhada: REQ-049 (detecção da origem,
  `review-origin.mjs`), REQ-050 (limite de candidatas, `--max-candidates`, branches
  integradas) e a parte do REQ-052 que exclui o que veio por merge da origem e compara por
  SHA os arquivos sem `patch`. Registrar aqui o que saiu e o que ficou, com o motivo.
- [ ] T107 Depois da #204: trocar o REQ-053 e a isenção do REQ-035 por uma regra só: spec sem a marcação
  `SDD review: v1` sempre bloqueia, e um gdev dispensa. Remover `specNewAtBase` e o caso
  "base ilegível isenta". Antes, conferir se algum PR toca uma spec antiga sem ser o
  trabalho dela (padrões 1 e 4).
- [ ] T108 Depois da #204: inverter o "na dúvida, libera" nos demais pontos: listar no código cada caminho
  que isenta quando não consegue ler ou decidir (por exemplo `catch` que devolve isento), e
  decidir cada um; PR sem spec que altera código passa a exigir dispensa de gdev (padrão 1).
- [ ] T109 Depois da #204: reanálise geral depois de T106 a T108: procurar outras regras que possam ser
  simplificadas ou apagadas; consolidar as regras da spec numa tabela única, sem remendos;
  propor a emenda do item 13 da constitution (só um gdev aprova) (padrão 4).
- [ ] T110 Depois da #204: rodada `--pr` mais leve: reavaliar quantos revisores cada modo e risco precisam
  (as últimas rodadas com 6 quase não acharam nada) e decidir em lote os achados baixos
  abertos (121 em 2026-12-25; 69 em 2026-12-30, os `open` de severidade baixa no registro) (padrão 5).
- [x] T111 Movida para a #206 (não feita no #31). Antes de adotar um modelo novo nos revisores, medi-lo contra os achados já
  registrados (rodar os revisores nos commits dos achados conhecidos e contar quantos ele
  encontra), e dizer no resumo da rodada o que é autodeclarado (padrão 3).
- [ ] T112 Depois da #204: corrigir o registro da T097: o `pr-create` não tem teste próprio do bloqueio do
  REQ-053 (achado da rodada `--pr` de 2026-12-24); acrescentar o teste, junto com o da base
  ilegível (achado de `095-pr-r4.json`), ou registrar que a T107 os torna desnecessários.
- [x] T113 Dispensada por um gdev em 2026-12-29: a trava contra PR empilhado no `sdd-pr-check`
  e no `pr-create` (#204) basta; no `review-check` ela só avisaria mais cedo.
- [x] T114 Depois da #207: fazer o `/sdd-review` aceitar o novo PR da mesma Issue que a #207
  permite (Issue de volta de Ready for Release para In Progress): rodadas `--branch` e `--pr`
  sobre o que a branch traz de novo e numeração do registro continuando a da spec.
  Feita em 2026-12-30: o comportamento já existia (rodada `--pr` presa ao patch do PR, bypass
  da base sem efeito); ficou coberto por teste em `review-remote.test.mjs` e documentado.
- [x] T115 Depois do merge da #204 e da #207: trazer a `develop` para esta branch (merge commit),
  resolver os conflitos de `pr-check.mjs`, `pr-create.mjs`, `pr-sync.mjs` e `release-sync.mjs`
  mantendo a trava contra PR empilhado (#204) e o novo PR da mesma Issue (#207), rodar a suíte e
  uma rodada `--pr`.
  Parte da #204 feita em 2026-12-29 (merge commit `e95b795`, suíte com 474 testes passando);
  falta a #207 e a rodada `--pr`. Parte da #207 feita em 2026-12-30 (suíte com 495 testes
  passando). Concluída em 2026-12-30: rodadas `--pr` 096 e 097 (o achado de segurança da 096 foi
  corrigido e confirmado na 097) e merge da `develop` com a #213 (suíte com 496 testes passando).

## Ajuste de 2026-12-30: o `--pr` não roda a cada push

Pedido por `luvittor` nesta sessão; spec e plan aprovados por ele em 2026-12-30 ("Aprovo a
spec", "Aprovo o plan"). O código não muda: o `pr-check` já bloqueia com a rodada `--pr`
faltante ou vencida.

- [x] T116 Trocar o gatilho do `--pr` ("depois do PR e a cada push") por "antes de pedir a
  aprovação de outro gdev e depois de corrigir achados" na spec, no plan, em `AGENTS.md`, em
  `docs/development-workflow.md` e em `.specify/commands/speckit.implement.md` (este último
  depois da rodada 108).
- [x] T117 Exceção de bootstrap, só no PR #168: o `sdd-pr-check` roda o `pr-check.mjs` da base
  (`develop`), que ainda não tem o `/sdd-review`, e por isso fica verde sem a rodada `--pr`.
  Até o merge, o agente roda `node scripts/sdd/pr-check.mjs 168` a partir desta branch antes de
  pedir a aprovação de outro gdev e depois de cada push. Conferido em 2026-12-31: com o head
  sem o registro da última rodada, ele sai com "pr: revisão vencida". Depois do merge, o check
  da base já bloqueia sozinho.
