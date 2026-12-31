# Validação — 00031 `/sdd-review`

## Automática (sandbox, sem rede)

```sh
node scripts/sdd/test.mjs
```

A sandbox passa a cobrir, com Git real, gh simulado e rede bloqueada:

| Cenário | Resultado esperado |
|---|---|
| Registro de rodada de spec, plan e tasks | arquivo `NNN-<etapa>-rN.json` válido no schema, com sequência e `rN` corretos |
| `quote` que não existe no conteúdo revisado | achado descartado com motivo em `dropped` |
| Mesmo achado em duas rodadas, com o código movido | a segunda rodada não o reporta (mesma impressão digital) |
| Achado médio recusado pelo agente | `review-decide` aceita e a próxima rodada não o reporta |
| Achado alto recusado sem `--gdev` | `review-decide` recusa |
| Décima rodada com achado bloqueante aberto e sem decisão de gdev | `review-record` grava (o limite é de 10 rodadas) |
| Rodada seguinte à décima, com achado bloqueante ainda aberto e sem decisão de gdev | `review-record` recusa |
| Rodada seguinte à décima, sem achado bloqueante aberto | `review-record` grava |
| Correção confirmada pela rodada seguinte | estado `fixed` |
| Spec editada só em `Estado:`, aprovação ou caixas | revisão continua atual |
| Spec editada no corpo | revisão vencida (aviso) |
| Commit só em `reviews/` depois do `--pr` | revisão do PR continua atual |
| Spec sem `SDD review: v1` que a `develop` já tem | `review-check` e `pr-check` isentam |
| Spec nova sem `SDD review: v1` | `review-check`, `pr-create` e `pr-check` bloqueiam; só a dispensa de gdev libera (REQ-053) |
| Spec marcada sem `Risk:` | vale High |
| Risco reduzido na branch sem decisão | `review-check` e `pr-check` bloqueiam |
| Sequência repetida | `review-check` aponta erro |
| `--pr` em PR mergeado | nenhuma chamada de escrita ao gh simulado |
| `--pr` com achado em linha do diff, arquivo do PR e fora do PR | comentário de linha, de arquivo e item do resumo, respectivamente |
| `--pr` repetido sem push | nenhum comentário novo; o resumo da mesma rodada é atualizado, não duplicado |
| nova rodada `--pr` | um resumo novo; o da rodada anterior fica como estava e a base da rodada é o mais recente |
| Thread resolvida de achado | não repostado |
| Achado baixo corrigido | reply + `resolveReviewThread`; achado alto nunca resolvido pelo script |
| `pr-create` com revisão faltante | recusa sem criar PR |
| `pr-check` com `reviews/` malformado no head | falha com erro de schema, sem executar nada do PR |
| `review-context --branch` com prompts em `develop` | contexto usa a versão de `develop`; `touchesReviewer` quando o diff altera prompts; `bootstrap` sem a versão de `develop` |
| Ponteiro `.claude/skills/sdd-review/SKILL.md` | mesmo `name`/`description` da canônica |

## Estatísticas dos registros (`jq`)

Os registros em `specs/NNNNN-*/reviews/` já trazem as métricas por revisor; não há relatório agregado. Exemplos,
na raiz do repositório. O caminho `specs/00031-criar-…/reviews/` é o desta spec: em outra feature, troque `00031-criar-…` pela pasta da spec dela (o filtro `select` ignora decisões e dispensas):

```sh
# Funil e custo por revisor, somando todas as rodadas da spec
jq -s '[.[] | select(.schema == "sdd-review/round@1") | .reviewers[]]
  | group_by(.id) | map({ revisor: .[0].id, rodadas: length,
      brutos: (map(.rawFindings) | add), triagem: (map(.droppedByTriage // 0) | add),
      verifier: (map(.droppedByVerifier) | add), trecho: (map(.droppedByQuote // 0) | add),
      duplicados: (map(.duplicates // 0) | add), ms: (map(.durationMs) | add),
      tokens: (map(.tokens // 0) | add) })' specs/00031-*/reviews/*.json

# Tempo, tokens e achados por agente, modelo e esforço (autodeclarados)
jq -s '[.[] | select(.schema == "sdd-review/round@1") | .reviewers[]]
  | group_by([.agent, .model, .effort])
  | map({ agent: .[0].agent, model: .[0].model, effort: .[0].effort, execucoes: length,
      ms: (map(.durationMs) | add), tokens: (map(.tokens // 0) | add),
      brutos: (map(.rawFindings) | add) })' specs/00031-*/reviews/*.json

# Achados novos que cada rodada gravou
jq -s '[.[] | select(.schema == "sdd-review/round@1") | { stage, round, novos: (.findings | length) }]' \
  specs/00031-*/reviews/*.json
```

`agent`, `model` e `effort` só aparecem quando o orquestrador os informou; sem eles, o grupo aparece como `null`.
Os exemplos foram executados com `jq` sobre registros de teste.

## Manual (dogfood nesta Issue)

1. Com o Claude Code, na branch desta Issue: `/sdd-review --branch`. Conferir o
   manifesto em `/.tmp/sdd-review/`, os subagentes por revisor e o registro em
   `reviews/`.
2. Repetir com o Codex (`$sdd-review --branch`) e conferir que o registro tem o
   mesmo formato.
3. Abrir o PR e rodar `/sdd-review --pr N`: comentários com marcador, resumo
   único com `bootstrap: true`. Rodar de novo sem push, com `--full` (sem ele o
   segundo comando para em "Não há commits novos"), e conferir que nada é
   repostado.
   Num PR empilhado sobre outra branch de trabalho, depois de um merge da origem no
   head mais um commit próprio, rodar `/sdd-review --pr N` de novo: só os arquivos do
   commit próprio entram, e a nota (`incrementalNote`) diz a origem, a ponta e os
   arquivos que vieram do merge e ficaram de fora (REQ-052).
4. Recusar um achado baixo com justificativa e conferir a resposta e a thread
   resolvida.
5. Rodar `node scripts/sdd/review-check.mjs` e `node scripts/sdd/pr-check.mjs N`.
   A spec 00031 tem `SDD review: v1`, então as revisões dela são avaliadas (não há
   isenção, D7): o resultado mostra o estado de cada etapa e os bloqueios, se houver.

## Pré-checagem e proteção (fim da implantação)

1. Listar PRs recentes para `develop` por tipo (trabalho, back-sync `main`,
   bots) e confirmar que o `SDD PR contract` dispara e passa ou isenta em cada um.
2. Com autorização de admin, adicionar `Validate SDD PR contract` aos checks
   obrigatórios de `develop`.
3. Reler a proteção via gh e registrar o resultado na Issue.
