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
4. `node scripts/sdd/review-record.mjs --run <dir>` → grava o registro.
5. No `--pr`, `node scripts/sdd/review-pr.mjs --run <dir>` → publica no PR.
6. O agente corrige, recusa os baixos e médios (`review-decide.mjs`) ou para e
   chama um gdev, conforme as regras.

## Scripts (Node, sem dependências, em `scripts/sdd/`)

Todos saem com código 1 e mensagem em português quando há erro, pelo `main()` de
`core.mjs`. Nenhum lê ponteiro ou cache.

### `review-context.mjs <modo> [--task ID] [--pr N] [--full]`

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
  - no `--pr`, os comentários e threads com marcador.
- Imprime o manifesto em stdout.

### `review-record.mjs --run DIR`

- Lê `raw/` e o resultado de `triage` e `verifier` em `DIR`.
- Confere cada `quote` no commit revisado e descarta, registrando o motivo, o que
  não confere.
- Calcula as impressões digitais, remove duplicatas contra o estado derivado,
  aplica as verificações, calcula a sequência e o `rN` e valida contra o schema.
- Grava `specs/NNNNN-*/reviews/NNN-<etapa>-rN.json`, quando `record: true`.
- Recusa a quarta rodada da etapa sem decisão de gdev posterior à terceira.
- Imprime o resumo: achados novos, abertos e bloqueantes.

### `review-decide.mjs --fingerprint FP[,FP] --outcome dismissed|accepted-risk|reopen --reason TEXTO [--gdev LOGIN --human-approved]`

- Sem `--gdev`, registra `actor: agent` e recusa achados altos ou de segurança.
- Com `--gdev`, exige `--human-approved`.

### `review-decide.mjs --waive ETAPA --kind missing|stale --reason TEXTO --gdev LOGIN --human-approved`

- Grava `NNN-waiver.json`, cobrindo o escopo atual.

### `review-check.mjs [--stage plan|tasks|implement|pr] [--json]`

- `--stage` indica o ponto do fluxo que vai começar e verifica as etapas
  anteriores a ele. O padrão é `pr`. A etapa `pr` (revisão do PR atual) é
  avaliada pelo `pr-check.mjs`, no PR.
- Uma redução de risco é liberada por uma dispensa com `stage: risk`,
  `kind: risk-reduction` e `coversScope` `inicial->atual`.

- Determinístico e sem IA. Lê a spec (marcação, risco), `reviews/` e o estado do
  git.
- Informa, para a etapa pedida ou para todas: exigidas, presentes, faltantes,
  vencidas, dispensadas, achados bloqueantes, redução de risco e sequências
  repetidas.
- Código de saída 2 quando há bloqueio. Spec sem `SDD review: v1` → isenta,
  código 0.

### `review-pr.mjs --run DIR`

- Requer PR aberto. Em PR fechado ou mergeado, não publica.
- Publica uma review `event: COMMENT` com os comentários de linha ou de arquivo
  (D6) dos achados novos. Achados fora do PR vão para o resumo.
- Cria ou edita o comentário de resumo `<!-- sdd-review:summary -->`, com:
  - último commit e `patchHash` revisados;
  - achados abertos, incluindo os que só existem no resumo;
  - todas as decisões de gdev e dispensas;
  - avisos de `bootstrap` e de `touchesReviewer`.
- Responde e resolve as threads de achados baixos e médios verificados como
  corrigidos ou recusados pelo agente. Nunca resolve threads de achados altos ou
  de segurança.
- Nunca aprova, pede mudanças, faz merge nem fecha PR.

## Integrações com scripts existentes

| Script | Mudança |
|---|---|
| `core.mjs` | `specMarker()`, `specRisk()` (lê `Risk:` e `Fast-track risk:`), helpers de reviews, threads e conteúdo do PR pela API |
| `from-issue.mjs` + template de spec | gravam `SDD review: v1` e `Risk:` |
| `fast-track.mjs` | `escalate` reescreve `Risk:` |
| `pr-create.mjs` | executa `review-check` completo antes de criar o PR e recusa se houver bloqueio |
| `pr-check.mjs` | para specs marcadas: lê `reviews/` e `spec.md` do head do PR pela API, valida os schemas (dado não confiável), avalia faltantes, `pr` vencida, achados bloqueantes e redução de risco, e falha com a lista |
| `sdd-pr-check.yml` | sem mudança de gatilho. Permissões de leitura já bastam |

## Marcadores

- Cabeçalho da spec: `SDD review: v1`, `Risk: Low|Medium|High`.
- Comentário de achado: `<!-- sdd-review:finding <fingerprint> -->`.
- Comentário de resumo: `<!-- sdd-review:summary {"headSha":"…","patchHash":"…"} -->`.
