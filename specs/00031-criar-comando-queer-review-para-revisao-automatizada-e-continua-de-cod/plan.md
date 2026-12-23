# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/31 · Spec: [spec.md](spec.md)
Aprovação da spec: gdev `luvittor`, 2026-12-19, comentário
https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7861707862.
Os dois ajustes feitos durante o plan foram aprovados junto com o plan.

Artefatos: [research.md](research.md) (decisões D1–D12),
[data-model.md](data-model.md), [contracts/sdd-review-cli.md](contracts/sdd-review-cli.md)
e [quickstart.md](quickstart.md).

## Contexto técnico

- **Tipo:** Feature de infraestrutura SDD. Não há mudança funcional em
  `frontend/` nem em `backend/`.
- **Base observada em 2026-12-19:**
  - os scripts `scripts/sdd/*.mjs` usam Node 24 e gh, sem dependências npm, com
    o padrão `main()` de `core.mjs`;
  - a sandbox (`node scripts/sdd/test.mjs`) usa Git e PowerShell reais e gh
    simulado obrigatório;
  - o `sdd-pr-check.yml` roda com o código da base e permissões de leitura;
  - a proteção de `develop` exige `CI Required`, 1 aprovação e resolução das
    conversas;
  - `core.symlinks=false`;
  - não existe `.specify/extensions.yml`;
  - não existem `.claude/` nem `.agents/` no repositório.
- **Issue #31:** sem blockers. Risk High, no fluxo normal.

## Abordagem

Comando canônico em Markdown, executado pelo agente em uso, sobre um núcleo
determinístico em Node com gh (D1). O modelo propõe os achados, e o script
calcula impressões digitais, hashes, sequência e estado (D2).

Peças:

1. **Skill canônica** em `.agents/skills/sdd-review/`, com um ponteiro em
   `.claude/skills/sdd-review/` e teste contra divergência (D3). Ela contém:
   - os prompts dos 12 revisores, adaptados de BMAD e Superpowers com
     procedência registrada (D11);
   - a referência ao formato de round, finding, decision e waiver, definido em
     `data-model.md` e validado em código por `validateRecord`
     (`scripts/sdd/review-core.mjs`). Ajuste da Fase 1: sem arquivos JSON Schema.
2. **Scripts novos** em `scripts/sdd/`: `review-context.mjs`,
   `review-record.mjs`, `review-decide.mjs`, `review-check.mjs` e
   `review-pr.mjs`, com funções compartilhadas em `core.mjs`. Os contratos estão
   em [contracts/sdd-review-cli.md](contracts/sdd-review-cli.md).
3. **Regras do revisor vindas de `develop`:** em `--branch` e `--pr`, os prompts
   são lidos de `origin/develop`. Há sinalização quando o diff altera o próprio
   revisor, e bootstrap quando `develop` ainda não os tem (D4).
4. **Confiança:** decisões de gdev e dispensas seguem o modelo procedimental do
   `--human-approved`, auditável mas não à prova de adulteração. O resumo do PR
   expõe todas para o segundo gdev, que aprova o PR (D5).
5. **PR:** comentários de linha, de arquivo ou item do resumo, numa review
   `COMMENT`. Há marcadores ocultos, um resumo único editado a cada rodada e
   threads resolvidas pelo agente só para achados baixos e médios (D6).
6. **Corte e risco:** `SDD review: v1` e `Risk:` no cabeçalho das novas specs. A
   redução de risco exige decisão. A 00031 também
   recebeu a marcação e segue as regras, como dogfood (D7).
7. **Gatilhos:** instruções no "Gate local obrigatório" dos comandos
   `speckit.*`, no AGENTS.md e na documentação. A exigência fica no
   `review-check.mjs`, no `pr-create.mjs` e no `pr-check.mjs` (D8).
8. **Revisão vencida:** hashes normalizados de documentos, hash do diff para
   task e branch, e hash do patch do PR (D9).
9. **Checagens determinísticas** são registradas e repassadas aos revisores, sem
   bloquear (D10).
10. **Constitution 1.3.0:**
    - o item 8 passa a dizer que o processo pressupõe agentes de IA e continua
      agnóstico de agente;
    - um novo princípio torna a revisão em camadas com `/sdd-review` parte do
      fluxo, sem substituir os gates humanos.

    Também mudam AGENTS.md, `.specify/UPSTREAM.md` (novas adaptações dos
    comandos), `docs/development-workflow.md` e `docs/sdd-sandbox.md`.

### Gatilhos por comando

| Comando ou script | Início | Fim |
|---|---|---|
| `speckit.specify` | — | `--spec` (High). No Medium, fica para o checkpoint |
| `speckit.plan` | `review-check --stage plan` | `--plan` (High) |
| `speckit.tasks` | `review-check --stage tasks` | `--tasks` (High). No Medium: `--spec`, `--plan` e `--tasks` antes do `fast-track checkpoint` |
| `speckit.implement` | `review-check --stage implement` | `--task ID` por task que altera arquivos (Medium/High); `--branch` ao final |
| `pr-create.mjs` | `review-check` completo, bloqueante | — |
| Depois do PR e a cada push | — | `--pr` (instrução no AGENTS.md) |

## Fases de implementação

Cada fase termina com a sandbox verde e pode ser revisada isoladamente.

1. **Núcleo e schemas:**
   - schemas;
   - funções de `core.mjs`: marcação, risco, normalização, impressão digital,
     leitura dos registros e estado derivado;
   - `review-check.mjs`;
   - testes da matriz, da revisão vencida, da redução de risco e de sequência
     repetida.
2. **Registro e decisões:** `review-context.mjs` (modos locais),
   `review-record.mjs` e `review-decide.mjs`, com testes de rodada, descarte por
   trecho, deduplicação, critério de parada e válvula de 10 rodadas, decisões e dispensas.
3. **Skill e revisores:**
   - `SKILL.md` canônica, prompts dos 12 revisores, ponteiro do Claude Code,
     `PROVENANCE.md`;
   - teste de divergência do ponteiro;
   - leitura dos prompts de `develop`, com bootstrap e `touchesReviewer`.
4. **PR:**
   - `review-pr.mjs` e o `--pr` no `review-context.mjs`;
   - extensão do gh simulado para review comments, threads (GraphQL), edição de
     comentário, `resolveReviewThread` e conteúdo de arquivos por ref;
   - testes de postagem, deduplicação, PR fechado e resolução restrita.
5. **Integração com o fluxo:**
   - `from-issue.mjs` e o template gravam a marcação e o risco;
   - `fast-track.mjs escalate` reescreve `Risk:`;
   - `pr-create.mjs` bloqueia;
   - `pr-check.mjs` avalia as specs marcadas pela API, validando os schemas;
   - gatilhos nos comandos `speckit.*`;
   - constitution 1.3.0, AGENTS.md, UPSTREAM e documentação.
6. **Dogfood e proteção:**
   - `--branch` e `--pr` nesta Issue com Claude Code e Codex (quickstart);
   - pré-checagem dos tipos de PR;
   - com autorização de admin, `Validate SDD PR contract` passa a ser
     obrigatório em `develop`, relido via gh.
7. **Trabalho importado (REQ-049):** `review-origin.mjs` e seus testes, os dois adaptadores
   (API e git), o gh simulado, o contrato, a `SKILL.md` e a task correspondente. Termina
   com a sandbox verde.

### Ajuste de 2026-12-23: trabalho importado de outra branch (REQ-049)

Aprovado por `luvittor` em 2026-12-23. O motivo é o PR #192, empilhado sobre esta
branch: a primeira rodada do `--pr` trouxe 77 arquivos, contra 9 do que ele acrescentou.

- **Escolha da origem, uma função pura** em `scripts/sdd/review-origin.mjs`
  (`chooseOrigin`), que recebe as candidatas já medidas e o número de arquivos da branch
  contra `develop`. Ela aplica a regra da spec: ignora candidata com diff vazio ou cuja
  ponta contém o head, ordena por arquivos, depois linhas, depois commit mais recente, e só
  devolve a origem se o diff tiver menos arquivos que o da branch contra `develop`. As
  constantes (limite de 20 candidatas, padrão de nome `tipo/NNNNN-...` com ID diferente do
  da própria spec) ficam no mesmo módulo.
- **Dois adaptadores medem as candidatas**, um por modo:
  - `--pr` (API, `review-github.mjs`): lista as branches com `GET .../branches`, página a
    página (`per_page=100&page=N`), filtra pelo nome e, para cada candidata, lê
    `compare/candidata...head` (arquivos, linhas, `status`, `merge_base_commit`). Mais de 20
    candidatas não se cortam nem se ordenam: o `--pr` revisa o PR inteiro, com o motivo.
    Um compare com os arquivos truncados, ou qualquer erro de API, também vira "PR inteiro".
    O desempate pelo commit mais recente só se paga quando há empate em arquivos e linhas:
    aí lê `GET .../commits/{sha da ponta}` das empatadas e compara a data do commit.
  - `--branch` (git local, `review-scope.mjs`): lê `origin/*` com `git for-each-ref`, mede
    cada candidata com `git diff --numstat candidata...HEAD` e descarta as que contêm o
    head (`merge-base --is-ancestor`). O limite é o mesmo: mais de 20 candidatas, a branch
    inteira, com o motivo. A data do commit vem de `git log -1 --format=%cI`.
- **A base incremental é o merge-base** da origem com o head. Ela entra pelo mesmo ponto que
  já existe: o `branchBase` do `--pr` (hoje a última rodada de `--branch`) e o
  `branchIncrement` do `--branch` (hoje a rodada anterior). A origem só é tentada quando
  não há base melhor: sem rodada de `--branch` registrada e sem resumo no `--pr`, ou na
  primeira rodada do `--branch`. Os escopos e o hash continuam cobrindo o PR e a branch
  inteiros, e o motivo, ou a base escolhida, vai para `incrementalNote` e `checks.incremental`.
- **A volta por merge não vale para a origem:** importar a outra branch por merge é o caso
  esperado, então o teste "há merge desde a última revisão" só se aplica à base vinda de
  rodada, não à vinda da origem.
- **Sandbox e testes:** o `fake-gh.cjs` passa a listar branches (paginado) e a devolver
  `status`, `ahead_by`, `files` e `merge_base_commit` no compare. Os testes cobrem: empilhado
  (uma e duas camadas), `develop` direto, sem candidata, limite de 20, candidata
  descendente, compare truncado, erro de API, `--full` e a mesma regra no `--branch` com git
  real. Cada comportamento novo é conferido com uma mutação que o teste precisa derrubar.
- **Documentos:** contrato (`review-context.mjs --pr` e `--branch`), `SKILL.md`, `tasks.md`
  e a nota de origem na spec já escrita.

## Impactos e dependências

- **Segurança:**
  - Diffs, comentários, Issue e `reviews/` do PR são dados não confiáveis. Os
    prompts deixam isso explícito, e o `pr-check` valida os schemas sem executar
    nada do PR.
  - O CI continua rodando o código da base, com permissões de leitura.
  - O revisor não pode ser afrouxado pela própria branch (D4).
- **Infraestrutura:**
  - A proteção de `develop` ganha um check obrigatório no fim.
  - Se o check falhar por defeito próprio, continua existindo o bypass de admin.
- **Custo:** os tokens são gastos na assinatura de quem roda o agente. Não há
  chave de API no CI.
- **Arquivos novos versionados:**
  - `.agents/skills/sdd-review/**` e `.claude/skills/sdd-review/SKILL.md`;
  - `specs/*/reviews/*.json`;
  - scripts e testes em `scripts/sdd/`.
- **Sem mudança em:** `frontend/`, `backend/` e dados ou migrations.
- **Dependências:** nenhuma Issue bloqueante. A #166 (BMAD) não bloqueia.

## Validação

- Automática: `node scripts/sdd/test.mjs`, com os cenários de
  [quickstart.md](quickstart.md). Cobre REQ-005 a 017, 020 a 024, 026, 031 a 037 e
  REQ-049 (a escolha da origem em `review-origin.mjs`, e a primeira rodada do `--pr` e do
  `--branch` com o gh simulado e o git real). O ajuste do REQ-015 (primeira rodada do
  `--pr` que continua da rodada de `--branch`, T061) já tem seus testes.
- Manual (dogfood): Claude Code e Codex nesta Issue. Cobre REQ-001 a 004,
  REQ-019 e REQ-025 (instruções em comentário tratadas como dado).
- Revisão documental: constitution, AGENTS.md, UPSTREAM e docs. Cobre REQ-027,
  REQ-028 e REQ-030.
- Proteção relida via gh depois da alteração. Cobre REQ-038.
- REQ-018 (nunca aprovar, pedir mudanças ou fazer merge): teste que confere que
  o `review-pr` só chama endpoints de comentário e thread.

## Constitution check

- **Rastreabilidade:** Issue #31 → branch `feat/00031-…` → `specs/00031-…/`. Uma
  spec para toda a mudança.
- **Escopo:** dentro do aprovado. Os dois ajustes de REQ-031/035/037 foram
  aprovados junto com o plan (item 6).
- **Gates humanos:** spec e plan aprovados; review de outro gdev no PR;
  alteração de proteção feita ou autorizada por admin. O comando nunca aprova
  nem faz merge.
- **Agentes não forjam aprovação:** o modelo de confiança é declarado (D5), sem
  prometer que um agente não consiga forjar uma decisão.
- **Item 8:** alterado por esta Issue, conforme a spec. A constitution vai para
  1.3.0, com revisão humana.
- **Blockers:** nenhum.

## Aprovação humana

Ajuste de 2026-12-23 (REQ-049, seção acima): aprovado por `luvittor` em sessão de trabalho com agente ("Aprovo o plan"), em 2026-12-23.

Aprovado por `luvittor` em 2026-12-19: https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7861881562
