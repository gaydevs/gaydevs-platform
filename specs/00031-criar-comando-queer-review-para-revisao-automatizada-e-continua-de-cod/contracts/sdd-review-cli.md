# Contratos — 00031 `/sdd-review`

## Skill (entrada para os agentes)

| Caminho | Papel |
|---|---|
| `.agents/skills/sdd-review/SKILL.md` | canônica: lida pelo Codex e por qualquer agente compatível com Agent Skills |
| `.agents/skills/sdd-review/reviewers/<id>.md` | um prompt por revisor (`general`, `bugs`, `acceptance`, `tests`, `security`, `pr-threads`, `spec-fidelity`, `spec-quality`, `plan`, `tasks`, `triage`, `verifier`) |
| `scripts/sdd/review-core.mjs` | validadores de round, finding, decision e waiver (formato no data-model) |
| `.agents/skills/sdd-review/PROVENANCE.md` | fontes, versões e licenças |
| `.claude/skills/sdd-review/SKILL.md` | ponteiro para a skill canônica, com o mesmo `name`/`description` |

Invocação: `/sdd-review <modo> [opções]` no Claude Code e `$sdd-review` no Codex.

Fluxo que a skill descreve:

1. `node scripts/sdd/review-context.mjs <modo>` → manifesto JSON.
2. Para cada revisor do manifesto, abrir um subagente com contexto novo, passando
   o prompt e o pacote de contexto daquele revisor. Cada subagente grava
   `raw/<revisor>.json`. Sem subagentes, os revisores rodam em sequência e a
   rodada registra `independence: reduced`.
3. `triage` e depois `verifier`, sobre os achados brutos e os já existentes.
4. `node scripts/sdd/review-run.mjs --run <dir>` → monta `raw/` e `verified.json` a partir de `meta.json` e chama `review-record.mjs --run <dir>`, que grava o registro.
5. No `--pr`, `node scripts/sdd/review-pr.mjs --run <dir>` → publica no PR.
6. O agente corrige, recusa os baixos e médios (`review-decide.mjs`) ou para e
   chama um gdev, conforme as regras.

## Scripts (Node, sem dependências, em `scripts/sdd/`)

Todos saem com código 1 e mensagem em português quando há erro, pelo `main()` de
`core.mjs`. Nenhum lê ponteiro ou cache.

### `review-context.mjs <modo> [--task ID] [--pr N] [--full] [--max-candidates N]`

- Resolve a spec pela branch, como os helpers existentes. Sem branch SDD, aceita
  só `--staged` e `--pr`, com `record: false`.
- Calcula o risco e a lista de revisores pela matriz.
- Monta `/.tmp/sdd-review/<etapa>-<timestamp>/` com:
  - `manifest.json`: modo, etapa, risco, revisores, escopo, `record`,
    `bootstrap` e `touchesReviewer`;
  - `context/<revisor>.md`: prompt do revisor, vindo de `origin/develop` em
    `--branch` e `--pr` (D4);
  - os artefatos ou o diff;
  - os achados existentes, com o estado derivado;
  - no `--pr`, os comentários e threads com marcador;
  - no `--branch` incremental, `diff.patch` com o que mudou desde o `headCommit` da
    última rodada de branch e `full.patch` com a branch inteira (o `review-record` o
    usa para saber o que a branch introduziu). Na primeira rodada, se a branch foi
    empilhada sobre outra branch de trabalho (`tipo/NNNNN-...` de outra spec), o diff
    parte do ponto em que se separaram (REQ-049): entre as branches remotas candidatas
    vale a de menor diff de três pontos (menos arquivos, depois menos linhas, depois o
    commit mais recente), só se tiver menos arquivos que a branch contra develop, sem
    descendente nem diff vazio. Branches já integradas em develop (REQ-050) não são
    candidatas nem contam para o limite; a nota informa quantas foram ignoradas. O limite
    é 40 candidatas ainda fora de develop e `--max-candidates N` (inteiro de 1 a 200,
    só com `--branch` e `--pr`) o muda; acima de 200 branches a verificar, não há
    como escolher. Sem candidata que reduza, com mais candidatas que o limite ou com
    erro, revisa a branch inteira com o motivo. Sem rodada anterior, com `--full`, com
    o commit anterior fora do histórico, com merge desde ele ou com o risco acima do
    da rodada anterior, revisa a branch inteira; o motivo vai para `incrementalNote`.
    O `touchesReviewer` olha a branch inteira. Sem nada novo, recusa e orienta o
    `--full`.
- Imprime o manifesto em stdout.
- Recusa `--spec`, `--plan` e `--tasks` em Low, porque a revisão de documentos
  não existe nesse risco.
- `--task` e `--branch` exigem a árvore sem alterações fora de commit (os
  registros em `reviews/` não contam), para que o revisado seja um commit.
- Escopo de cada modo:
  - documentos: `{ artifact, path, contentHash }`;
  - `--branch`: `{ baseCommit, headCommit, diffHash }`, com `baseCommit` igual ao
    merge base de `origin/develop` e `HEAD`, de onde parte o diff `origin/develop...HEAD`
    (um fetch que só avança a `develop` não invalida a rodada em curso);
  - `--task ID`: `{ baseCommit, headCommit, diffHash }`. `baseCommit` é o
    `headCommit` da revisão de task anterior, se ele for ancestral de `HEAD`; senão,
    `origin/develop`. O diff cobre só os arquivos que a branch altera diretamente,
    menos os registros em `specs/*/reviews/`, para que um merge de `develop` não
    entre na task e a rodada não revise o próprio registro. Em `spec.md`, `plan.md`
    e `tasks.md` as edições administrativas (marcar a task, a linha de estado e a
    de aprovação) não contam, como no hash da branch (REQ-033). Sem diff, a task
    não altera arquivos e o comando recusa;
  - `--staged`: `{ headCommit, diffHash }` do `git diff --cached`.
- `context/<revisor>.md` usa o prompt da árvore de trabalho nos modos de
  documento, `--task` e `--staged`, com `bootstrap: false` e
  `touchesReviewer: false`. Em `--branch` e `--pr`, usa o de `origin/develop`; um
  prompt que `develop` ainda não tem vem da árvore de trabalho e marca
  `bootstrap: true`. `touchesReviewer` é `true` quando o diff altera
  `.agents/skills/sdd-review/`, `.claude/skills/sdd-review/` ou os scripts da revisão
  (`scripts/sdd/review-*`, `core.mjs` e `pr-check.mjs`), que rodam da branch.

#### Mudança grande

- Até 300 mil caracteres de diff, a rodada é uma só, como sempre.
- Acima disso, o diff é dividido em partes de até 300 mil caracteres, na ordem dos caminhos. Um arquivo maior que uma
  parte é cortado entre linhas, e a continuação informa a linha em que retoma. O manifesto traz
  `parts: [{ number, patch, files }]`, e o script recusa se algum arquivo alterado ficar fora das partes.
- Cada revisor que lê o diff tem `context/<revisor>.partN.md` e responde em `raw/<revisor>.partN.json`. `triage`,
  `verifier` e `pr-threads` rodam uma vez só. O `review-run` junta as respostas em `raw/<revisor>.json`, e o
  `review-record` recusa a rodada se faltar a resposta de alguma parte.
- Acima de 5 partes, com uma linha maior que uma parte ou com documentos (`--spec`, `--plan`, `--tasks`) que somam mais
  de 300 mil caracteres, o comando recusa sem criar a rodada.
- `withoutDiff` no manifesto lista os arquivos alterados sem conteúdo no diff (binários ou grandes demais para o
  GitHub), que o revisor deve abrir.

#### Pasta da rodada

| Arquivo | Quem escreve | Conteúdo |
|---|---|---|
| `manifest.json` | `review-context` | `version`, `mode`, `stage`, `task?`, `spec`, `specDirectory`, `risk`, `reviewers`, `scope`, `files`, `record`, `bootstrap`, `touchesReviewer`, `createdAt`, `runDir`, `parts?`, `withoutDiff?` |
| `context/<revisor>.md` (ou `.partN.md`) | `review-context` | prompt, escopo, material e formato de saída |
| `parts/N.patch` | `review-context` | a parte N do diff, só em mudança grande |
| `artifacts/<caminho>` ou `diff.patch` | `review-context` | documentos copiados ou o diff revisado |
| `findings.json` | `review-context` | achados registrados: `fingerprint`, `state`, `stage`, `reviewer`, `severity`, `category`, `title`, `location`, `quote` |
| `raw/<revisor>.json` | cada revisor; o de `triage` e `verifier`, o `review-run` | o revisor grava `{ reviewer, durationMs: 0, findings }`. O tempo, os tokens, `agent`, `model` e `effort` (texto, autodeclarados) são medidos ou informados pelo orquestrador em `timings` de `meta.json`, e o `review-run` completa `raw/` com eles. Em `raw/`, campo desconhecido ou medida diferente da de `meta.json` é recusado. Cada achado tem `severity`, `category`, `title`, `location` (`{ path, startLine, endLine }` ou `{ path, section }`), `quote`, `evidence`, `suggestion`, `preExisting`, sem `fingerprint` nem `reviewer`. `triage` e `verifier` respondem ao orquestrador, e o `review-run` grava o `raw/` deles com `findings: []` |
| `verified.json` | agente, depois de `triage` e `verifier` | `{ independence, checks, findings, dropped, verifications }`. `findings` traz os achados confirmados, cada um com `reviewer`; `dropped` traz `{ reviewer, title, reason, by? }`, com `by` igual a `triage` ou `verifier` (sem `by`, vale `verifier`); `verifications` traz `{ fingerprint, result: fixed \| still-present }` só de achados abertos |
| `record.json` | `review-record` | cópia do registro gravado, ou o registro não versionado |

Os arquivos dos revisores são validados de forma estrita: campo desconhecido,
`fingerprint` vindo do modelo, revisor fora da rodada ou verificação de achado que
não está aberto recusam a gravação inteira.

### `review-run.mjs --run DIR [--assemble-only]`

- Lê `meta.json` em `DIR`: `{ independence, checks?, timings, triage?, verifier? }`. `timings` traz, para cada revisor do
  manifesto, `{ durationMs, tokens?, agent?, model?, effort? }`; `triage` e `verifier` trazem a resposta JSON de cada um.
- Completa `raw/<id>.json` com os tempos, grava `verified.json` (revisor de origem de cada achado pelo `raw/`, `by` dos
  descartes pelo papel) e chama `review-record`. Recusa se faltar tempo de revisor ou a resposta do `triage` ou do `verifier`.
- Recusa a rodada se algum achado proposto por um revisor não estiver em `findings` nem em `dropped` do `meta.json`
  (um achado alto ou de segurança não some sem decisão e sem rastro), nem atrás de outro mais leve do mesmo trecho. Cada descarte grava a `severity` e a `category`
  que o achado tinha. Sem GraphQL na sessão, as threads do PR vêm das rotas REST (T062). Na primeira rodada do `--pr`, a base é o `headCommit` da última rodada de branch no head do PR (incremental de branch para PR); sem ela, é o ponto em que o PR se separou da outra branch de trabalho escolhida pelo menor diff (REQ-049), e o merge desde essa base não faz voltar ao PR inteiro; sem nada novo além de registros, a rodada tem `files` vazio e só publica. Nas rodadas seguintes do `--pr` (incrementais, sem `--full`) de um PR com branch de origem (REQ-052), o que chegou por merge dessa origem não conta: a rodada reidentifica a origem (mesmas regras e `--max-candidates`), lê a árvore da ponta (`git/trees`) e tira da rodada o arquivo cujo blob no head é o da ponta (ou que está ausente nos dois); renomeado, sem `sha`, árvore cortada, erro ou 300 arquivos mantêm a lista da comparação, com o motivo na nota (arquivo sem `patch`, grande ou binário, é comparado pelo blob como os demais). A nota traz a origem, a ponta (7 caracteres) e os arquivos excluídos. O `incrementalNote` do `--pr` e do `--branch` (incremental, ou o motivo de revisar tudo) vai para `checks.incremental`.
- `--assemble-only` monta os arquivos e não grava o registro.

### `review-record.mjs --run DIR`

- Recusa uma pasta de rodada que já tem `record.json`: para concluir a publicação de um
  `--pr`, basta repetir o `review-pr.mjs`.
- Lê `raw/` e `verified.json` em `DIR`. Recusa se faltar a saída de algum revisor
  do manifesto.
- Recusa se o conteúdo revisado mudou depois do contexto (escopo recalculado
  diferente do manifesto).
- Confere cada `quote` no conteúdo revisado (árvore de trabalho para documentos,
  `headCommit` para código, índice para `--staged`) e descarta, registrando o
  motivo, o que não confere.
- Copia `tokens`, `agent`, `model` e `effort` de cada `raw/<revisor>.json` para o registro e
  calcula, por revisor, `droppedByTriage`, `droppedByVerifier`, `droppedByQuote` e `duplicates`.
- Calcula as impressões digitais, remove duplicatas contra o estado derivado (não são duplicatas, e reabrem: um achado `fixed` que volta, um recusado pelo agente que volta mais grave e um pré-existente de task que a branch introduziu; no mesmo trecho, fica a maior severidade),
  aplica as verificações, calcula a sequência e o `rN` e valida o registro.
- Um achado cujo trecho contém linha adicionada pelo diff nunca é gravado como
  pré-existente.
- Grava `specs/NNNNN-*/reviews/NNN-<etapa>-rN.json`, quando `record: true`, sem
  sobrescrever. Registros com erro em `reviews/` impedem a gravação.
- Recusa uma nova rodada quando a etapa já tem 10 rodadas (válvula de custo) desde a última decisão
  ou dispensa de gdev e ainda há achado **bloqueante** aberto dela (alto, médio ou segurança). Achado baixo
  não conta; sem achado bloqueante aberto, a rodada seguinte é permitida.
- Imprime o resumo: achados novos, abertos, descartados, bloqueantes (com `[só um gdev recusa]` nos altos e de
  segurança) e a contagem de informativos (baixos).

### `review-decide.mjs --fingerprint FP[,FP] --outcome dismissed|accepted-risk|reopen --reason TEXTO [--gdev LOGIN --human-approved]`

- Sem `--gdev`, registra `actor: agent` e recusa achados altos ou de segurança e
  `accepted-risk`, que é sempre decisão de gdev.
- Com `--gdev`, exige `--human-approved`, e `--human-approved` exige `--gdev`.
- `dismissed` e `accepted-risk` só valem para achados abertos; `reopen`, só para
  achados que não estão abertos.

### `review-decide.mjs --waive ETAPA --kind missing|stale --reason TEXTO --gdev LOGIN --human-approved`

- Grava `NNN-waiver.json`, cobrindo o escopo atual. Vale para `spec`, `plan`,
  `tasks` e `branch`. Para `pr`, use `--waive pr --pr N`: o `coversScope` é o
  `patchHash` do PR lido pela API, o mesmo valor que o `sdd-pr-check` compara.
  A dispensa de `branch` grava também `headCommit` (o HEAD em que o gdev a deu).
  No check remoto ela vale quando é mais nova que a última rodada de branch e só
  enquanto, depois de `headCommit`, mudaram apenas registros de revisão e edições
  administrativas dos documentos (caixas de task, `Estado:`, aprovação). Dispensa
  sem `headCommit` não vale no check remoto, e código enviado depois dela volta a
  exigir revisão (o hash de diff do git não é reproduzível pela API).
- `missing` exige que a etapa não tenha rodada; `stale`, que a última rodada
  esteja vencida.

### `review-decide.mjs --waive risk --kind risk-reduction --reason TEXTO --gdev LOGIN --human-approved`

- Grava a dispensa da redução de risco, com `coversScope` `maior->atual` (o maior risco da base e da branch)
  calculado pelo script. Recusa se o risco não foi reduzido.

### `review-decide.mjs --waive all --reason TEXTO --gdev LOGIN --human-approved`

- Bypass: dispensa todas as regras do `/sdd-review` no PR da branch (REQ-047), inclusive
  para código enviado depois. Não aceita `--kind` nem `--pr`.
- Vale depois do commit e push do registro. `review-check` e `sdd-pr-check` passam, com
  quem dispensou, o motivo e cada item dispensado como aviso.
- O registro que já está em `develop` é de um PR anterior e não vale para o seguinte.
- É a única gravação aceita quando há registro inválido na pasta.

### `review-check.mjs [--stage plan|tasks|implement|pr] [--json]`

- `--stage` indica o ponto do fluxo que vai começar e verifica as etapas
  anteriores a ele. O padrão é `pr`. A etapa `pr` (revisão do PR atual) é
  avaliada pelo `pr-check.mjs`, no PR.
- Uma redução de risco é liberada por uma dispensa com `stage: risk`,
  `kind: risk-reduction` e `coversScope` `maior->atual` (o maior risco da base e da branch).

- Determinístico e sem IA. Lê a spec (marcação, risco), `reviews/` e o estado do
  git.
- Informa, para a etapa pedida ou para todas: exigidas, presentes, faltantes,
  vencidas, dispensadas, achados bloqueantes, redução de risco, sequências
  repetidas, registros apagados ou alterados e arquivos estranhos em `reviews/`.
- Código de saída 2 quando há bloqueio. Spec sem `SDD review: v1` que a `develop` já tem →
  isenta, código 0. Spec sem a marcação que a `develop` ainda não tem (spec nova) → bloqueia,
  salvo a dispensa de um gdev (`--waive all`) (REQ-053).

### `review-pr.mjs --run DIR`

- Requer PR aberto. Em PR fechado ou mergeado, não publica.
- Recusa se o PR recebeu commits depois do contexto, salvo quando o `patchHash` é o
  mesmo (push só dos registros). Repetir a mesma rodada completa o que faltou, sem
  repostar.
- Publica uma review `event: COMMENT` com os comentários de linha dos achados
  novos. O comentário de arquivo (D6) vai à parte, um a um, em
  `POST /pulls/N/comments` com `subject_type: "file"`, porque a review em lote não
  o aceita. Achados fora do PR vão para o resumo.
- Publica um comentário de resumo novo a cada rodada (`<!-- sdd-review:summary -->`; os das rodadas
  anteriores ficam como histórico e não são editados). Só o resumo de mesma identidade (sequência e
  commit; fora da branch, commit, hash do PR e executor) é atualizado, quando a rodada é repetida. O
  resumo traz:
  - último commit e `patchHash` revisados;
  - achados abertos, incluindo os que só existem no resumo e os itens abertos fora do PR do resumo
    anterior, que continuam até o `verifier` confirmar a correção;
  - todas as decisões de gdev e dispensas;
  - avisos de `bootstrap` e de `touchesReviewer`.
- Responde e resolve as threads de achados baixos e médios verificados como
  corrigidos ou recusados pelo agente, nesta ordem: a resposta leva o marcador
  `<!-- sdd-review:reply ID estado -->`, de modo que uma rodada repetida depois de
  uma falha só resolve, sem responder duas vezes. Só uma rodada versionada (na
  branch do PR) responde e resolve. Nunca resolve threads de achados altos ou de
  segurança.
- Nunca aprova, pede mudanças, faz merge nem fecha PR.

## Integrações com scripts existentes

| Script | Mudança |
|---|---|
| `core.mjs` | `specMarker()`, `specRisk()` (lê `Risk:` e `Fast-track risk:`), helpers de reviews, threads e conteúdo do PR pela API |
| `from-issue.mjs` + template de spec | gravam `SDD review: v1` e `Risk:` |
| `fast-track.mjs` | `escalate` reescreve `Risk:` |
| `pr-create.mjs` | executa `review-check` completo antes de criar o PR e recusa se houver bloqueio |
| `pr-check.mjs` | para specs marcadas: lê `reviews/` e `spec.md` do head do PR pela API, valida os schemas (dado não confiável), avalia faltantes, `pr` vencida, registro apagado ou alterado, arquivo estranho em `reviews/`, publicação da última rodada de `pr` não concluída, achado bloqueante que só existe num resumo do PR, achados bloqueantes e redução de risco, e falha com a lista. Faz o mesmo com a spec marcada que o PR traz pela branch ou por arquivos de uma spec que a base ainda não tem. Numa spec marcada já mergeada que o PR só edita, não pede revisões, mas recusa marcação removida, Risk reduzido, registro apagado ou alterado e registro novo; o bypass de um gdev no PR libera esses bloqueios também, à vista. No Actions, o bypass sai como anotação e no resumo do job |
| `sdd-pr-check.yml` | sem mudança de gatilho. Permissões de leitura já bastam |

## Marcadores

- Cabeçalho da spec: `SDD review: v1`, `Risk: Low|Medium|High`.
- Comentário de achado: `<!-- sdd-review:finding <fingerprint> -->`.
- Achado do resumo que o registro já tinha encerrado e uma rodada fora da branch viu de novo:
  `<!-- sdd-review:reported N -->` ao lado do marcador do achado, com `N` igual ao último registro que ela conhecia.
- Comentário de resumo: `<!-- sdd-review:summary {"headSha":"…","patchHash":"…","sequence":N} -->`.
  `sequence` é a rodada versionada cuja publicação o resumo encerra; falta numa rodada
  não versionada sem publicação versionada anterior do mesmo patch.
  A base da rodada incremental e a leitura do CI vêm do resumo mais recente do executor por
  `created_at` (o maior id desempata); se ele foi apagado ou perdeu o marcador, vale o anterior
  válido, e sem nenhum valem as regras da primeira rodada.
