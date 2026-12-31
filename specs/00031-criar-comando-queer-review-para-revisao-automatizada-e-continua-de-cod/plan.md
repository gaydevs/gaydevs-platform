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
   `COMMENT`. Há marcadores ocultos, um comentário de resumo novo a cada rodada (REQ-051; só o de mesma identidade é atualizado) e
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
| Depois do PR, antes de pedir a aprovação de outro gdev, e depois de corrigir achados | `pr-check` no CI, bloqueante com a rodada `--pr` faltante ou vencida | `--pr` (instrução no AGENTS.md); não a cada push |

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
8. **Branches integradas e limite (REQ-050):** o filtro das integradas em `develop` e o
   limite configurável nos dois adaptadores, a opção `--max-candidates`, o gh simulado, o
   contrato, a `SKILL.md` e as tasks. Termina com a sandbox verde e a conferência de leitura
   no PR #192.

### Ajuste de 2026-12-23: trabalho importado de outra branch (REQ-049)

Aprovado por `luvittor` em 2026-12-23. O motivo é o PR #192, empilhado sobre esta
branch: a primeira rodada do `--pr` trouxe 77 arquivos, contra 9 do que ele acrescentou.

- **Escolha da origem, uma função pura** em `scripts/sdd/review-origin.mjs`
  (`chooseOrigin`), que recebe as candidatas já medidas e o número de arquivos da branch
  contra `develop`. Ela aplica a regra da spec: ignora candidata com diff vazio ou cuja
  ponta contém o head, ordena por arquivos, depois linhas, depois commit mais recente, e só
  devolve a origem se o diff tiver menos arquivos que o da branch contra `develop`. As
  constantes (limite de candidatas, hoje trocado pelo do REQ-050; padrão de nome `tipo/NNNNN-...` com ID diferente do
  da própria spec) ficam no mesmo módulo.
- **Dois adaptadores medem as candidatas**, um por modo:
  - `--pr` (API, `review-github.mjs`): lista as branches com `GET .../branches`, página a
    página (`per_page=100&page=N`), filtra pelo nome e, para cada candidata, lê
    `compare/candidata...head` (arquivos, linhas, `status`, `merge_base_commit`). Acima do limite (REQ-050)
    as candidatas não se cortam nem se ordenam: o `--pr` revisa o PR inteiro, com o motivo.
    Qualquer erro de API também vira "PR inteiro". Um compare com 300 arquivos ou mais (o limite da
    lista) é descartado só como candidata, sem desistir das outras; se o próprio PR tem 300
    arquivos ou mais, volta ao "PR inteiro" com o motivo (complemento aprovado do REQ-050).
    O desempate pelo commit mais recente só se paga quando há empate em arquivos e linhas:
    aí lê `GET .../commits/{sha da ponta}` das empatadas e compara a data do commit.
  - `--branch` (git local, `review-scope.mjs`): lê `origin/*` com `git for-each-ref`, mede
    cada candidata com `git diff --numstat candidata...HEAD` e descarta as que contêm o
    head (`merge-base --is-ancestor`). O limite é o mesmo (REQ-050): acima dele, a branch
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
  (uma e duas camadas), `develop` direto, sem candidata, limite (REQ-050), candidata
  descendente, compare truncado, erro de API, `--full` e a mesma regra no `--branch` com git
  real. Cada comportamento novo é conferido com uma mutação que o teste precisa derrubar.
- **Documentos:** contrato (`review-context.mjs --pr` e `--branch`), `SKILL.md`, `tasks.md`
  e a nota de origem na spec já escrita.

### Ajuste de 2026-12-23: branches integradas e limite configurável (REQ-050)

Complemento da validação real (aprovado por `luvittor` em 2026-12-23, em sessão de trabalho com agente, na resposta "aprovar"; registrada em https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-8008950499): no #192, a candidata
`feat/00115-...` passa de 300 arquivos e a comparação truncada abortava toda a detecção. A
regra proposta: uma candidata com 300 arquivos ou mais é descartada (não pode reduzir um PR
que cabe na lista) e as outras seguem; se o próprio PR chega a 300 arquivos, volta ao PR
inteiro com o motivo. Isto substitui, só nesse caso, a linha "compare truncado vira PR
inteiro" do REQ-049 acima. Risco conhecido (achado baixo da rodada 073): se o head fez merge
de `develop`, a comparação da origem real pode passar de 300 por causa do merge, ser
descartada, e outra candidata menor ser escolhida, escondendo código do PR. Alternativa recusada: manter
PR inteiro sempre que houver truncada.

Spec aprovada por `luvittor` em 2026-12-23 ("Aprovo a spec"). O motivo é o PR #192: das 56
branches de trabalho do repositório, 53 já estão em `develop`, e o limite fixo de 20 fazia
a primeira rodada revisar o PR inteiro.

- **Regras puras em `review-origin.mjs`.** `originCandidates` passa a devolver todas as
  branches de outras specs, e só desiste se houver mais de 200 a verificar (teto fixo de
  `maxVerified = 200`, que limita as chamadas). Uma função nova, `limitCandidates(names,
  integrated, limit)`, tira as integradas, conta quantas foram ignoradas e, se as restantes
  passarem do limite, devolve o motivo com o número de candidatas, o limite e a sugestão de
  `--max-candidates`. A lista nunca é cortada ou ordenada para caber. `defaultLimit = 40` e
  `maxLimit = 200` ficam no mesmo módulo, junto com `parseLimit`, que valida o valor da
  opção (inteiro de 1 a 200) e recusa o resto com a mensagem de uso.
- **Quem está integrado, por adaptador.**
  - `--pr` (API, `review-github.mjs`): para cada branch de outra spec, `compare/develop...branch`
    com `per_page=1`; `behind` ou `identical` é integrada. Erro numa dessas chamadas faz o
    `--pr` revisar o PR inteiro, com o motivo, como já acontece com os outros erros de API.
  - `--branch` (git local, `review-scope.mjs`): uma chamada,
    `git branch --remotes --merged origin/develop --format=%(refname)`, sem custo por
    branch. O guarda da sandbox já aceita `branch`.
- **Fluxo de `originBase` e `firstRoundIncrement`.** Lista as branches, tira o próprio ID e
  as fora do padrão, aplica o teto de 200, descobre as integradas, aplica `limitCandidates`,
  e só então mede as restantes (o `compare` de três pontos). Uma medida truncada (300
  arquivos ou mais) descarta aquela candidata, ou, se o PR tem 300 arquivos ou mais, volta ao
  PR inteiro com o motivo; a origem é escolhida entre as demais pela função que já existe. A nota passa a dizer quantas integradas foram ignoradas, e o motivo de
  desistência quando acima do limite.
- **A opção `--max-candidates N`** entra em `review-context.mjs`, no `parseArguments`, e é
  recusada fora de `--branch` e `--pr`. O valor segue como parâmetro para `originBase` e
  `firstRoundIncrement`; sem a opção, vale `defaultLimit`. Numa rodada que já tem base
  (rodada anterior de `--branch`), a opção não faz nada, porque a origem não é procurada.
- **Sandbox e testes.** O `fake-gh.cjs` passa a responder `compare/develop...branch` com
  `status`, para as integradas. Testes puros em `review-origin.test.mjs` (integradas fora
  da contagem, limite de 40, teto de 200, `parseLimit`). No adaptador da API: as 56
  branches do caso real em escala (53 integradas, 3 não), o limite acima e abaixo com
  `--max-candidates`, erro na checagem de integrada e a nota com a contagem. No git real:
  branches criadas em um ancestral de `develop` (sem `git merge`, que a sandbox proíbe)
  contam como integradas. Candidata de 300 arquivos: descartada com outra candidata menor
  escolhida, e PR de 300 arquivos voltando ao PR inteiro com o motivo, cada um com sua
  mutação (já implementados). Cada comportamento novo é conferido por uma mutação que o teste
  precisa derrubar.
- **Documentos:** contrato (`review-context.mjs --pr` e `--branch`, a opção nova), `SKILL.md`
  e `tasks.md`. A conferência de leitura no PR #192 fica numa task à parte, porque depende
  do `gh` real.

### Ajuste de 2026-12-23: um comentário de resumo novo a cada rodada (REQ-051)

Spec aprovada por `luvittor` em 2026-12-23 ("Aprovo a spec"). O motivo é o PR #192, em que
o gdev preferiu ver comentários novos a ter o resumo editado a cada rodada.

Onde o resumo único está hoje, e o que muda:

- `review-github.mjs`, `markedComments` (leitura do PR): hoje pega o resumo do executor com
  o menor id (`summaries[0]`) e lê os itens dele. Passa a pegar o **mais recente válido**
  pelo `created_at` do GitHub, com desempate pelo maior id do comentário (a sequência só identifica), e a ler os itens só dele. Se o
  mais recente foi apagado ou perdeu o marcador, vale o anterior; sem nenhum, vale o
  caminho da primeira rodada (REQ-015). Um segundo ponto de leitura, `readSummaries`, já
  devolve todos os resumos e é usado por `isPublished`, que continua valendo (basta um
  resumo da rodada).
- `review-pr.mjs` (publicação): hoje edita o resumo se o corpo mudou e posta se não existe.
  Passa a **postar um resumo novo** quando nenhum resumo do executor tem a identidade da
  rodada (sequência e commit; fora da branch, commit, hash do PR e executor) e a
  **atualizar o de mesma identidade** quando o corpo mudou. O rodapé passa a dizer que cada
  rodada publica um comentário novo e que os anteriores ficam como histórico. Os itens
  abertos fora dos arquivos do PR do resumo anterior entram no novo (a leitura já os
  carrega em `summaryItems`), até o `verifier` confirmar a correção.
- `review-remote.mjs` (check de CI): o "resumo dessa rodada" continua sendo achado por
  `isPublished`; os itens "só no resumo" passam a vir só do resumo mais recente válido de
  cada executor, em vez de todos os resumos.
- Resumos antigos, editados em rodadas passadas, valem como resumos anteriores sem
  migração. Nada muda nos comentários de achado nem nas threads (REQ-016, REQ-017).

Risco: o ruído (um comentário por rodada, mais notificações) e o custo de ordenar por
`created_at` (um comentário editado mantém a data de criação). Os dois são os de escolha da
spec; não há mitigação além de documentar.

Fases (após a 8, no fim): 9. leitura do mais recente e identidade da rodada no
`review-github.mjs`; 10. publicação nova ou atualização no `review-pr.mjs`; 11. leitura do
CI no `review-remote.mjs`; 12. fake-gh (datas de criação), testes e mutações; 13. contrato,
`SKILL.md` e conferência real (só leitura) no #192. A ordem de execução é a das tasks T075 a T082: o suporte do fake-gh (fase 12) vem
primeiro, porque os testes das outras fases dependem dele, e a conferência da fase 13 só
prova a leitura de um resumo editado (os PRs reais só têm um), a regra do mais recente fica
provada pelos testes com o gh simulado. Cada fase de 9 a 12 termina com a sandbox
verde (`node scripts/sdd/test.mjs`) e cada regra nova com uma mutação derrubada pelo teste; a
fase 13 termina com a conferência no #192 relatada.

### Ajuste de 2026-12-23: o merge da origem fora das rodadas incrementais (REQ-052)

Spec aprovada por `luvittor` em 2026-12-23 ("Aprovo a spec"). O motivo é o PR #192: a
segunda rodada listou 17 arquivos, 3 do PR e 14 trazidos por um merge da branch de origem.

Onde isso acontece hoje, e o que muda:

- `review-github.mjs`, `loadPullRequest`: numa rodada incremental sem `fromBranch`, a lista
  é a comparação `incrementalFrom...head` restrita aos arquivos do PR (`reviewed`). Passa a
  receber uma função `originFiles(pr, files, reviewed)` (injetável, como `branchBase`) e, só quando o
  PR tem origem e a rodada é incremental e sem `--full`, cortar de `reviewed` os arquivos
  que têm o mesmo blob na ponta da origem. Sem origem, com falha ou com 300 arquivos, nada
  é cortado e a nota diz o motivo.
- `review-github.mjs`, nova `originDiff(pr, files, reviewed, options)` (`files`: lista do PR, com `sha`, `status` e `patch`; `reviewed`: a da comparação): reaproveita a escolha de
  `originBase` (mesmas candidatas, filtro das integradas e limite, REQ-049 e REQ-050; sai
  refatorada para devolver também o nome e a ponta da origem). A igualdade é **por arquivo
  contra a ponta atual**, não por comparação de três pontos (que usaria o merge-base e
  tiraria justamente os arquivos de um merge antigo que a origem mudou depois): uma única
  leitura da árvore da ponta (`git/trees/<ponta>?recursive=1`, com o SHA de blob de cada
  caminho) e, para cada arquivo da rodada, o SHA de blob no head (campo `sha` da lista de
  arquivos do PR, não da comparação; "ausente" é decidido por `status: removed`, nunca pela
  falta de `sha`, porque o GitHub traz o `sha` do blob antigo também para o removido) é comparado ao da árvore (caminho
  ausente vale "ausente"). Só sai da rodada o arquivo com o mesmo blob nos dois ou ausente
  nos dois. Ficam sempre na rodada, mesmo com blob igual: o arquivo renomeado
  (`status: renamed`, o nome anterior não é conferido), e o que não tem `sha` (o
  arquivo sem `patch`, grande ou binário, é comparado pelo blob; ver o ajuste de 2026-12-24). Custo: uma leitura da árvore por
  rodada incremental, além das da escolha da origem (REQ-050). Árvore cortada
  (`truncated`), erro da API ou limite de taxa: nada é cortado e a nota diz o motivo, sem
  nova tentativa; a rodada com 300 arquivos ou mais também não corta (a lista pode estar
  incompleta, como na spec).
- `review-context.mjs`: passa `originFiles` a `loadPullRequest` junto com `--max-candidates`.
  `checks.incremental` já é a nota da rodada (`manifest.incrementalNote`, texto, REQ-049);
  segue texto, sem mudar o formato nem o `validateRecord`: o texto passa a dizer também a
  origem, a ponta usada (7 caracteres) e a lista dos arquivos excluídos por virem da origem.
- Não mudam: a primeira rodada, o `--full`, o PR sem origem (REQ-049 já cobre a primeira
  rodada) e o hash do PR, que continua cobrindo o PR inteiro.

Risco: a merge antiga da origem, já descrita na spec (os arquivos dela ainda entram) e o
conflito resolvido com a versão da origem (sai da rodada); os dois ficam visíveis no registro
dos arquivos excluídos. Custo: mais chamadas de leitura ao gh (candidatas e uma comparação
por rodada incremental), com o mesmo limite do REQ-050.

Fases (após a 13, no fim): 14. fake-gh e testes primeiro (PR empilhado com rodada anterior
e merge da origem, arquivo alterado pelo PR, remoção e renomeação, sem origem, comparação
falha, árvore cortada ou 300 arquivos, `sha` devolvido para arquivo removido e o texto de
checks.incremental (origem, ponta de 7 caracteres, arquivos excluídos e o motivo quando não corta, com mutação), origem que avançou depois do merge, arquivo
removido só na origem, renomeado com blob igual ao da ponta, `--full`, primeira rodada); 15. `originDiff` e o corte em
`loadPullRequest`; 16. `review-context.mjs` e o registro em `checks.incremental`; 17.
contrato, `SKILL.md`, quickstart e conferência real (só leitura) no #192: deve listar só
`ApplicationPage.tsx`, o teste e o `plan.md` da spec 00184 (se o head do PR ainda não tiver o
merge ou tiver outro estado, relato o que o gh mostra). Cada fase termina com a sandbox
verde (`node scripts/sdd/test.mjs`) e cada regra nova com uma mutação derrubada pelo teste.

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
  REQ-049 e REQ-050 (a escolha da origem, o filtro das integradas e o limite em
  `review-origin.mjs`, e a primeira rodada do `--pr` e do `--branch` com o gh simulado e o
  git real), e REQ-052 (merge da origem fora da rodada incremental, com o gh simulado), e REQ-051 (dois resumos e o mais recente por `created_at`, com desempate pelo id
  do comentário; resumo apagado ou sem marcador; item aberto carregado para o resumo novo;
  CI lendo só o mais recente; mesma identidade atualiza e a outra posta; resumo antigo
  editado vale como anterior; rodapé novo), com o gh simulado em `fake-gh.cjs` (datas de criação
  e `created_at` igual). O ajuste do REQ-015 (primeira rodada do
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

Ajuste de 2026-12-23 (REQ-050, seção acima): spec aprovada por `luvittor` em sessão de trabalho com agente ("Aprovo a spec"); plan aprovado por `luvittor` na mesma sessão ("Aprovo o plan"). Referência verificável: https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-8008950499.

Ajuste de 2026-12-23 (REQ-051, seção acima): spec aprovada por `luvittor` em sessão de
trabalho com agente ("Aprovo a spec"). Plan aprovado pelo mesmo `luvittor` na mesma
sessão ("Aprovo o plan"), em 2026-12-23. Referência verificável: ainda não há comentário na
Issue #31 registrando as aprovações do REQ-051; até lá a única fonte é a sessão.

### Ajuste de 2026-12-24: arquivo sem `patch` comparado pelo SHA (REQ-052)

Spec alterada e aprovada por `luvittor` em 2026-12-24 ("Aprovo a spec"). O motivo é a
conferência real no PR #192: `spec.md` e `tasks.md` do 00031 (grandes demais para a API
devolver o `patch`) ficavam na rodada com o SHA igual ao da ponta da origem.

- `review-github.mjs`, `originDiff`: sai a condição `typeof item.patch !== 'string'` da
  lista dos que sempre ficam. Ficam, mesmo com blob igual, só o arquivo ausente da lista do PR,
  o renomeado e o sem `sha` (string). Um arquivo sem `patch` entra na mesma comparação de
  SHA dos demais: igual à ponta, sai; diferente, fica.
- Testes (antes do código): o caso "binário fica" do REQ-052 passa a ser "sem `patch` com SHA
  igual sai, e com SHA diferente fica", com mutação (voltar a manter todo arquivo sem `patch`
  deve quebrar o teste). Os casos de removido, renomeado e sem `sha` seguem.
- Docs: contrato (`sdd-review-cli.md`), `SKILL.md` e `quickstart.md` deixam de citar
  "binário" como arquivo que sempre fica. Conferência real (só leitura) no #192 de novo:
  espera-se só `ApplicationPage.tsx`, o teste e o `plan.md` da 00184.
- Não muda mais nada: a nota, o limite de 10 nomes, a rodada que só veio por merge e as
  demais exceções. Risco: nenhum novo; o SHA é igual só se o conteúdo é idêntico.

Ajuste de 2026-12-23 (REQ-052, seção acima): spec aprovada por `luvittor` em sessão de
trabalho com agente ("Aprovo a spec"). Plan aprovado pelo mesmo `luvittor` na mesma
sessão ("Aprovo o plan"), em 2026-12-24 (UTC). Referência verificável: ainda não há comentário na Issue #31 registrando as aprovações do
REQ-052; até lá a única fonte é a sessão.

Ajuste de 2026-12-24 (REQ-052, arquivo sem `patch`): spec aprovada por `luvittor` na mesma
sessão ("Aprovo a spec"). Plan aprovado pelo mesmo `luvittor` na mesma sessão ("Aprovo o
plan"), em 2026-12-24 (UTC). Referência verificável: ainda não há comentário na Issue #31
registrando esta aprovação; até lá a única fonte é a sessão.

### Ajuste de 2026-12-24: spec nova sem a marcação bloqueia (REQ-053)

Hoje `review-check` e `remoteReviewCheck` tratam "sem a marcação" como "isenta" e não
distinguem spec antiga de spec nova (`review-check.mjs:33`, `review-remote.mjs:221`). A
mudança acrescenta um só critério, "a pasta da spec já existe na base?", e não toca nas
regras de marcação, de Risk, de severidade nem de dispensa.

- **Critério de spec nova.** A pasta `specs/<ID>-*` não existe na base (`origin/develop` no
  local; `pr.base.sha` no remoto), achada pelo prefixo do ID, como `mergedAtBase` já faz
  (`review-remote.mjs`). Pasta que a `develop` já tem continua isenta sem a marcação
  (REQ-035). Um único helper, `specNewAtBase`, por lado (local e remoto), com a mesma regra.
- **Local (`review-scope.mjs`, `review-check.mjs`).** Em `evaluate`, quando
  `!target.marked` e a marcação não foi removida (`markerRemoved`), se a pasta é nova a
  resposta deixa de ser `{ exempt: true }` e passa a ser um bloqueio no mesmo formato do
  caso "marcação removida": `risk: 'high'`, `blocking: ['spec: spec nova sem a marcação
  SDD review: v1 ...']`, com o texto dizendo qual linha acrescentar. Como `withBypass`
  já roda sobre o resultado em `main`, o `--waive all` de um gdev libera esse bloqueio sem
  código novo; `pr-create.mjs` já chama `review-check --stage pr` e herda o bloqueio.
- **Remoto (`review-remote.mjs`, `pr-check.mjs`).** Em `evaluateSpec`, o ramo `!marked &&
  !highest` só devolve `exempt` se a pasta existe na base; se é nova, devolve o mesmo
  bloqueio. `withBypass` já é aplicado em `remoteReviewCheck`. `specIntegrity` (spec já
  mergeada) não muda. `pr-check.mjs` chama `remoteReviewCheck` para a spec do PR e para as
  outras specs que o PR traz (`otherSpecIds`), então as duas ficam cobertas.
- **O que a dispensa precisa.** `review-decide.mjs --waive all` não exige a marcação (não
  há leitura de `marked` nele), então um gdev consegue gravar a dispensa numa spec sem
  marcação. A tarefa de teste confirma isso, e não se assume.
- **Testes (primeiro).** Os testes que hoje afirmam "isenta" para spec sem marcação
  (`review-check.test.mjs`, `pr-check.test.mjs`, `review-remote.test.mjs`) precisam deixar
  a spec sem marcação já na base para continuar valendo como "antiga"; spec sem marcação e
  fora da base ganha testes novos de bloqueio, de marcação acrescentada, de dispensa de gdev
  e de spec antiga isenta. Mutação: trocar o critério por "sempre isenta" tem de derrubar os
  testes novos.
- **Contrato e docs.** `contracts/sdd-review-cli.md`, `SKILL.md` e `docs/sdd-implementation.md`
  deixam de dizer "sem a marcação, isenta" sem ressalva: a isenção vale só para spec que a
  `develop` já tem.
- **Riscos.** (1) Uma spec nova de um trabalho sem Issue/spec (PR sem spec) continua isenta:
  é o REQ-035 e fica fora. (2) Spec renomeada de pasta: o prefixo do ID é o critério, então
  renomear o slug não torna a spec nova. (3) Branch empilhada: a pasta de uma spec que a
  branch de origem trouxe por merge ainda não está na `develop` e conta como nova; ela só
  bloqueia se estiver sem a marcação, caso que a origem marcada não tem. (4) Até o merge, o
  `pr-check` do CI roda o código da `develop` e não aplica a regra, como já ocorre com as
  demais. (5) No `review-check` local, se `origin/develop` não pode ser lido, `specNewAtBase`
  devolve falso e a spec vale como isenta, como hoje: sem base não se sabe se a spec é nova,
  e bloquear tudo num checkout sem `origin/develop` quebraria o uso normal. O lado remoto
  usa a árvore do `pr.base.sha`, que o GitHub sempre devolve.

Ajuste de 2026-12-24 (REQ-053, seção acima): spec aprovada por `luvittor` na mesma sessão
("Aprovo a spec"). Plan aprovado pelo mesmo `luvittor` na mesma sessão ("Aprovo o plan"), em
2026-12-24 (UTC). Referência verificável: ainda não há comentário na Issue #31 registrando
esta aprovação; até lá a única fonte é a sessão.

Texto do risco (5) acrescentado depois da aprovação do plan, para documentar um caso que a
revisão `--plan` apontou; ele descreve o comportamento já implementado e não muda o plan.

Ajuste de 2026-12-30 (gatilho do `--pr`, spec "Gatilhos no fluxo SDD"): spec aprovada por
`luvittor` na mesma sessão ("Aprovo a spec"). O plan muda só a linha do `--pr` na tabela de
gatilhos por comando; o código não muda, porque o `pr-check` já bloqueia a rodada `--pr`
faltante ou vencida (`evaluateStages`). Com a aprovação do plan, o agente ajusta o mesmo
gatilho em `AGENTS.md`, `docs/development-workflow.md` e `.specify/commands/speckit.implement.md`
(a skill não fixa o gatilho). Plan
aprovado pelo mesmo `luvittor` na mesma sessão ("Aprovo o plan"), em 2026-12-30. Referência
verificável: ainda não há comentário na Issue #31 registrando esta aprovação; até lá a única
fonte é a sessão.
