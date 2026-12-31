# Modelo de dados — 00031 `/sdd-review`

Todos os registros são JSON UTF-8 em `specs/NNNNN-*/reviews/`. São imutáveis e
ordenados pela sequência global do nome. O núcleo em Node é o único que escreve
esses arquivos. Os validadores ficam em código, em `scripts/sdd/review-core.mjs`
(`validateRecord`), e recusam campos desconhecidos, porque os registros lidos do
PR são dado não confiável.

## Nomes de arquivo

```text
NNN-<etapa>-rN.json      rodada de revisão
NNN-decision.json        decisão sobre um ou mais achados
NNN-waiver.json          dispensa de revisão faltante ou vencida
```

- `NNN`: sequência global com 3 dígitos (4 ou mais se passar de 999). É o maior
  valor existente + 1. Sequência repetida é erro da verificação.
- `<etapa>`: `spec`, `plan`, `tasks`, `task-T003`, `staged`, `branch` ou `pr`.
- `rN`: rodada da mesma etapa, contada desde a última decisão ou dispensa de gdev
  para essa etapa.

## Round (rodada)

| Campo | Tipo | Notas |
|---|---|---|
| `schema` | `"sdd-review/round@1"` | |
| `sequence`, `stage`, `round` | int, string, int | calculados pelo script |
| `createdAt` | ISO-8601 | |
| `risk` | `low` \| `medium` \| `high` | risco aplicado |
| `scope` | objeto | ver abaixo |
| `reviewers` | lista | `{ id, ran, independent, rawFindings, droppedByVerifier, durationMs, droppedByTriage?, droppedByQuote?, duplicates?, tokens?, agent?, model?, effort? }` (ver abaixo) |
| `independence` | `isolated` \| `reduced` | informado pelo agente |
| `bootstrap` | bool | prompts vindos da branch porque `develop` ainda não os tem |
| `touchesReviewer` | bool | o diff altera arquivos do `/sdd-review` |
| `checks` | objeto | estado de lint, testes e CI informado ou lido |
| `findings` | lista de Finding | apenas os achados novos |
| `verifications` | lista | `{ fingerprint, result: fixed \| still-present }` para achados abertos que esta rodada conferiu |
| `dropped` | lista | `{ reviewer, title, reason, by? }` descartados, com `by` igual a `triage`, `verifier` ou `quote` (conferência do trecho, definido pelo script). Sem `by`, vale `verifier` |

Métricas de `reviewers[]` (por revisor, inclusive `triage` e `verifier`):

- Funil de uma rodada: `rawFindings` (propostos) → `droppedByTriage` → `droppedByVerifier` →
  `droppedByQuote` (trecho que não bate) → `duplicates` (já registrados) → o que sobra em
  `findings` (filtre por `reviewer`). `droppedByTriage`, `droppedByQuote` e `duplicates` são
  calculados pelo script; ausentes em registros antigos, valem 0.
- `durationMs` é medido pelo orquestrador. `tokens`, `agent`, `model` e `effort` são opcionais e
  **autodeclarados**, como `independence`: o script não os comprova. Servem às estatísticas por agente,
  modelo e esforço (exemplos de `jq` no quickstart).

`scope`:

- documentos: `{ artifact, path, contentHash }`, com o hash normalizado (D9);
- `task-*` e `branch`: `{ baseCommit, headCommit, diffHash }`;
- `staged`: `{ headCommit, diffHash }`, com o diff do índice;
- `pr`: `{ number, baseSha, headSha, patchHash, incrementalFrom }`.

## Finding (achado)

| Campo | Tipo | Notas |
|---|---|---|
| `fingerprint` | string | `sha256(path\|section + category + trecho normalizado)`, calculado pelo script |
| `reviewer` | string | id do revisor |
| `severity` | `low` \| `medium` \| `high` | |
| `category` | string | `bug`, `acceptance`, `tests`, `quality`, `security`, `spec`, `plan`, `tasks`, `thread` |
| `title` | string | uma linha |
| `location` | objeto | `{ path, startLine, endLine }` ou `{ path, section }` |
| `quote` | string | trecho citado, conferido pelo script no conteúdo revisado (árvore de trabalho para documentos, `headCommit` para código, índice para `staged`) |
| `evidence` | string | por que é um problema |
| `suggestion` | string | correção sugerida |
| `preExisting` | bool | nunca `true` se a linha foi alterada pela mudança |
| `prComment` | objeto? | `{ kind: line \| file \| summary, url? }`, preenchido só quando uma rodada versionada incorpora um comentário de PR (registros são imutáveis) |

Normalização do trecho: espaços em branco colapsados, fins de linha
uniformizados e sem número de linha. Mover o código não muda a impressão digital.
Alterar o trecho muda.

## Decision (decisão)

| Campo | Notas |
|---|---|
| `schema` | `"sdd-review/decision@1"` |
| `fingerprints` | achados afetados |
| `outcome` | `dismissed` \| `accepted-risk` \| `reopen` |
| `actor` | `agent` \| `gdev` |
| `gdev` | login, obrigatório quando `actor = gdev` |
| `humanApproved` | `true`, obrigatório quando `actor = gdev` |
| `reason` | justificativa, obrigatória |

Regras:

- O script recusa `actor: agent` para achados `high` ou de categoria `security`.
- Uma decisão de gdev reinicia a contagem de rodadas da etapa.

## Waiver (dispensa)

| Campo | Notas |
|---|---|
| `schema` | `"sdd-review/waiver@1"` |
| `stage` | etapa dispensada, `risk` para redução de risco ou `all` para o bypass |
| `kind` | `missing` \| `stale` \| `bypass` (só com `stage` `all` e `coversScope` `all`; vale para o PR inteiro enquanto o registro não estiver na base) \| `risk-reduction` (com `coversScope` `maior->atual`, por exemplo `high->low`) |
| `coversScope` | o hash ou commit que a dispensa cobre. Uma mudança posterior volta a exigir revisão |
| `headCommit` | opcional; na dispensa de `branch`, o HEAD em que o gdev a deu (o check remoto só a aceita se existir) |
| `gdev`, `humanApproved`, `reason` | obrigatórios |

## Estado derivado de cada achado

O estado vem da leitura dos registros em ordem:

```text
open ──(verificação fixed)──────────────▶ fixed
open ──(decision dismissed, agent)──────▶ dismissed-by-agent   (só low/medium não security)
open ──(decision dismissed|accepted-risk, gdev)─▶ decided-by-gdev
open ──(preExisting = true)─────────────▶ pre-existing         (não bloqueia)
fixed ──(achado de novo numa rodada)────▶ open
dismissed-by-agent ──(volta mais grave)─▶ open
pre-existing ──(rodada posterior o considera introduzido)─▶ open
qualquer ──(decision reopen)────────────▶ open
```

- Trecho alterado não reabre nada: muda a impressão digital e cria um achado novo.

- "Corrigido" só vem da verificação de uma rodada seguinte.
- Bloqueiam: `open` com `high`, `medium` ou `security` (`isBlocking`) no CI, em `pr-create` e na etapa.
  `low` é informativo: aparece como aviso e não bloqueia. Na etapa, 10 rodadas com `open` bloqueante pedem
  a decisão de um gdev (válvula de custo).

## Matriz de revisões exigidas

| Etapa | Low | Medium | High |
|---|---|---|---|
| `spec`, `plan`, `tasks` | — | exigidas antes do checkpoint | exigidas antes de cada gate |
| `task-*` (tasks que alteram arquivos) | — | aviso | aviso |
| `branch` | exigida | exigida | exigida |
| `pr` (atual) | exigida | exigida | exigida |

No CI, as revisões de task só geram aviso. As demais são obrigatórias, salvo
dispensa.

## Arquivos fora do versionamento

`/.tmp/sdd-review/<etapa>-<timestamp>/` guarda o manifesto, o pacote de contexto
por revisor, a saída bruta (`raw/<revisor>.json`) e o resultado consolidado
(`verified.json`), no formato definido no contrato ("Pasta da rodada"). É
ignorado pelo Git e serve para depuração.
