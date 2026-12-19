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
| Quarta rodada com achado aberto e sem decisão de gdev | `review-record` recusa |
| Quarta rodada sem achado aberto | `review-record` grava |
| Correção confirmada pela rodada seguinte | estado `fixed` |
| Spec editada só em `Estado:`, aprovação ou caixas | revisão continua atual |
| Spec editada no corpo | revisão vencida (aviso) |
| Commit só em `reviews/` depois do `--pr` | revisão do PR continua atual |
| Spec sem `SDD review: v1` | `review-check` e `pr-check` isentam |
| Spec marcada sem `Risk:` | vale High |
| Risco reduzido na branch sem decisão | `review-check` e `pr-check` bloqueiam |
| Sequência repetida | `review-check` aponta erro |
| `--pr` em PR mergeado | nenhuma chamada de escrita ao gh simulado |
| `--pr` com achado em linha do diff, arquivo do PR e fora do PR | comentário de linha, de arquivo e item do resumo, respectivamente |
| `--pr` repetido sem push | nenhum comentário novo; resumo editado, não duplicado |
| Thread resolvida de achado | não repostado |
| Achado baixo corrigido | reply + `resolveReviewThread`; achado alto nunca resolvido pelo script |
| `pr-create` com revisão faltante | recusa sem criar PR |
| `pr-check` com `reviews/` malformado no head | falha com erro de schema, sem executar nada do PR |
| `review-context --branch` com prompts em `develop` | contexto usa a versão de `develop`; `touchesReviewer` quando o diff altera prompts; `bootstrap` sem a versão de `develop` |
| Ponteiro `.claude/skills/sdd-review/SKILL.md` | mesmo `name`/`description` da canônica |

## Manual (dogfood nesta Issue)

1. Com o Claude Code, na branch desta Issue: `/sdd-review --branch`. Conferir o
   manifesto em `/.tmp/sdd-review/`, os subagentes por revisor e o registro em
   `reviews/`.
2. Repetir com o Codex (`$sdd-review --branch`) e conferir que o registro tem o
   mesmo formato.
3. Abrir o PR e rodar `/sdd-review --pr N`: comentários com marcador, resumo
   único com `bootstrap: true`. Rodar de novo sem push e conferir que nada é
   repostado.
4. Recusar um achado baixo com justificativa e conferir a resposta e a thread
   resolvida.
5. Rodar `node scripts/sdd/review-check.mjs` e `node scripts/sdd/pr-check.mjs N`.
   A spec 00031 não tem a marcação, então deve aparecer isenta (D7).

## Pré-checagem e proteção (fim da implantação)

1. Listar PRs recentes para `develop` por tipo (trabalho, back-sync `main`,
   bots) e confirmar que o `SDD PR contract` dispara e passa ou isenta em cada um.
2. Com autorização de admin, adicionar `Validate SDD PR contract` aos checks
   obrigatórios de `develop`.
3. Reler a proteção via gh e registrar o resultado na Issue.
