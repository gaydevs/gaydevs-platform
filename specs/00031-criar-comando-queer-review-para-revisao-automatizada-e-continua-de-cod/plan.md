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
   redução de risco exige decisão. A 00031 fica isenta e serve de dogfood (D7).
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
  [quickstart.md](quickstart.md). Cobre REQ-005 a 017, 020 a 024, 026, 031 a 037.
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

Aprovado por `luvittor` em 2026-12-19, na sessão de trabalho com agente.
Registro na Issue #31:
https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7861881562
