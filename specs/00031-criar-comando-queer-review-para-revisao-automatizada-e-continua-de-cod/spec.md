# 00031 — Criar comando `/sdd-review` para revisão automatizada e contínua do fluxo SDD

Issue: https://github.com/gaydevs/gaydevs-platform/issues/31
Estado: spec aprovada no gate humano em 2026-12-19. O ajuste REQ-051 foi aprovado por
`luvittor` em 2026-12-23, e o REQ-052 também, na mesma data; a alteração do REQ-052 de
2026-12-24 (arquivo sem `patch`) também; o REQ-053 (spec nova sem a marcação bloqueia) foi
aprovado por `luvittor` em 2026-12-24; o ajuste do gatilho do `--pr` (não roda a cada push)
foi aprovado por `luvittor` em 2026-12-30; ver "Aprovação humana".
SDD review: v1
Risk: High
Classificação: fluxo SDD normal, definido por `luvittor` em 2026-12-17.

## Problema e objetivo

O desenvolvimento do projeto está cada vez mais agêntico: agentes escrevem specs,
planos e código, e os PRs crescem em tamanho e complexidade. Quanto mais autonomia
os agentes têm, mais o projeto precisa de uma verificação independente, que
encontre problemas concretos antes da revisão humana. Hoje essa verificação vem
só do CodeRabbit, que será encerrado: o review automático dele já foi desligado
(#156) e ele fica disponível apenas por comando.

A Issue nasceu como `/shade-pr`, para revisar só PRs. Os comentários de
2026-12-15 e 2026-12-16 mudaram o escopo: a revisão deve acontecer em camadas,
ao longo de todo o fluxo SDD, antes e depois do PR. Esta spec substitui os
critérios de aceite do body da Issue, que ainda citam `/shade-pr`, e essa mudança
de escopo depende desta aprovação.

O objetivo é criar o comando `/sdd-review`, que revisa qualquer artefato do fluxo
SDD (spec, plan, tasks, código e PR) com revisores especializados e
independentes, filtra achados repetidos ou inválidos, registra cada rodada de
forma versionada e se integra ao fluxo SDD com verificação de que cada etapa foi
revisada. O comando funciona com qualquer agente de IA (Claude Code, Codex e
outros), sem depender de frameworks externos. A mudança também atualiza a
constitution: o processo passa a pressupor agentes de IA, continuando agnóstico
de agente.

O nome `/sdd-review` foi escolhido por ser intuitivo e apresentável: cobre
documentos e código, segue o padrão de mercado (o plugin SDD mais próximo usa
`/sdd:review`) e não colide com `/code-review` (Claude Code) nem `/review`
(Codex).

## Escopo e comportamento

### Modos de revisão

| Modo | O que revisa |
|---|---|
| `--spec` | `spec.md` da spec atual |
| `--plan` | `plan.md` da spec atual |
| `--tasks` | `tasks.md` da spec atual |
| `--task ID` | as alterações de uma task de `tasks.md` (por exemplo, `T003`) |
| `--staged` | as alterações preparadas para commit |
| `--branch` | a branch comparada com `develop`, sem o que ela importou de outra branch de trabalho: a primeira rodada revisa a branch inteira menos o importado; as seguintes, só o que mudou desde a anterior |
| `--pr NUMERO` | um PR existente, de forma incremental |

- O comando resolve a spec pela branch SDD atual, como os helpers existentes.
  Fora de uma branch SDD, só `--staged` e `--pr` funcionam, e o resultado não é
  versionado.
  Sem spec não há linha `Risk:`: o risco vale High, com a profundidade da coluna
  High (`--staged` usa os revisores de código de `--branch`; `--pr` usa os de
  `--pr`). Emenda de 2026-12-21: explicita o comportamento já implantado.
- `--full` força o `--pr` a revisar o PR inteiro, ignorando o incremental, e o
  `--branch` a revisar a branch inteira.
- Depois da primeira rodada `--branch`, as seguintes revisam só o diff desde o commit
  da rodada anterior e conferem os achados abertos, como o `--pr`. A branch inteira
  volta a ser revisada com `--full`, quando o commit da rodada anterior saiu do
  histórico (rebase), quando há merge desde ela ou quando o risco subiu desde ela
  (os revisores do novo nível leem tudo). O escopo registrado continua sendo
  o da branch inteira, e o motivo vai para `checks.incremental`.
- Na primeira rodada, o `--branch` também não revisa o que a branch importou de outra
  branch de trabalho: a branch de origem é escolhida pela mesma regra do `--pr` (menor
  diff de três pontos, `outra...HEAD`, entre as outras branches remotas de trabalho),
  com as mesmas voltas à branch inteira previstas para essa escolha (sem candidata que
  reduza o diff, mais candidatas que o limite (REQ-050), origem fora do padrão de nome, erro de API), e o
  motivo vai para `checks.incremental`. Uma
  branch que parte direto de `develop` não muda de comportamento.

### Revisores

O orquestrador (o agente que roda o comando) executa os revisores e depois fecha a
rodada com o `review-run.mjs`, que valida a rodada antes de gravá-la. Os scripts, e
não o modelo, calculam impressão digital, hash, sequência e estado. A mecânica da
montagem (arquivos intermediários e entradas do `review-run.mjs`) fica no plan e no
contrato da CLI. A inclusão do `review-run.mjs` foi confirmada por um gdev (T051).

| Revisor | Responsabilidade | Modos |
|---|---|---|
| `spec-fidelity` | a spec é fiel à Issue e aos comentários vigentes | `--spec` |
| `spec-quality` | requisitos verificáveis, critérios testáveis, lacunas, aderência à constitution | `--spec` |
| `plan` | o plan cobre todos os REQs; decisões e riscos coerentes com o código atual | `--plan` |
| `tasks` | toda REQ tem task e toda task tem origem na spec ou no plan | `--tasks` |
| `general` | qualidade geral e legibilidade com impacto real | código |
| `bugs` | bugs, casos de borda e comportamento inesperado | código |
| `acceptance` | aderência à spec e aos critérios de aceite | código |
| `tests` | lacunas de teste | código |
| `security` | segurança e privacidade | código |
| `pr-threads` | comentários e threads pendentes do PR | `--pr` |
| `triage` | consolida, remove duplicatas e prioriza | todos |
| `verifier` | confirma cada achado no artefato antes de reportar | todos |

- Os revisores especializados recebem contexto próprio e não veem a conversa de
  quem produziu o artefato nem os achados uns dos outros.
- Quando o agente oferece subagentes, os revisores rodam isolados, em paralelo
  quando possível. Sem subagentes, rodam em sequência, e a rodada registra a
  independência reduzida.
- O `verifier` lê o artefato fora do trecho alterado antes de confirmar um
  achado. Achados não confirmados são descartados com motivo registrado.
- A revisão prioriza problemas concretos e acionáveis. Ruído estilístico sem
  impacto não é reportado.
- Um problema que já existia antes da mudança é marcado como pré-existente e não
  bloqueia a etapa. Um bug introduzido pela mudança nunca é marcado como
  pré-existente.

### Profundidade por risco

O risco da Issue (Low, Medium, High) define a profundidade:

| Etapa | Low | Medium | High |
|---|---|---|---|
| `--spec`, `--plan`, `--tasks` | não roda | uma rodada obrigatória antes do checkpoint, com os revisores de documento; uma rodada de confirmação é permitida e confirma a correção de achado bloqueante (REQ-032) | antes de cada gate, com os revisores do modo |
| `--task ID` | não roda | `general` + `verifier` | `general` + `verifier` |
| `--branch` e `--pr` | `general` + `verifier` | `general`, `bugs`, `acceptance`, `tests` + `triage` + `verifier` | todos os revisores de código, incluindo `security` |

- No `--pr`, `pr-threads` roda em qualquer risco.
- Uma escalada de risco (`fast-track.mjs escalate`) passa a exigir a
  profundidade do novo nível nas etapas seguintes.
- O risco fica numa linha canônica no cabeçalho da spec (`Risk: Low`,
  `Risk: Medium` ou `Risk: High`), gravada pelo início do trabalho e pela
  escalada. Specs com o formato antigo `Fast-track risk:` continuam sendo lidas.
  Sem a linha, vale High.
- Uma redução do risco exige decisão de gdev, como uma dispensa. A verificação compara
  a linha `Risk:` atual com o maior risco que a spec marcada já teve, da base (`develop`)
  ao último commit da branch: uma escalada feita na própria branch também só volta atrás
  com um gdev. A decisão é um registro `risk-reduction` de gdev (REQ-031).
- `--task ID` só é exigido para tasks que alteram arquivos. Cada revisão de task
  registra o intervalo de commits revisado, que vai do commit da revisão de task
  anterior até o commit atual. A primeira revisão de task, e a seguinte a uma
  revisão cujo commit deixou de ser ancestral do atual, partem de `origin/develop`.
  Isso dispensa convenção de mensagem de commit.

### Achados

Cada achado tem, no mínimo:

- impressão digital estável: arquivo ou seção do artefato, categoria e hash do
  trecho, sem depender do número da linha;
- revisor de origem, severidade (baixa, média ou alta) e categoria (segurança é
  uma categoria própria);
- localização, evidência do problema e correção sugerida;
- estado: aberto, corrigido, recusado pelo agente, decidido por gdev ou
  pré-existente.

### Decisões sobre achados

- O agente pode corrigir qualquer achado.
- O agente pode recusar um achado de severidade baixa ou média, com
  justificativa obrigatória registrada.
- Achados de severidade alta ou de segurança só podem ser recusados por decisão
  de um gdev. O agente pode propor a recusa, mas o achado continua aberto até a
  decisão. O agente nunca registra uma decisão de gdev sem instrução humana
  explícita.
- Um achado só passa a "corrigido" quando a rodada seguinte confirma que o
  problema não existe mais. A declaração do agente, sozinha, não basta.
- Só bloqueiam a etapa os achados altos, médios ou de segurança abertos. Achado
  baixo é informativo: fica registrado e visível, mas não bloqueia o gate de CI
  (`review-check` e `pr-check`). A thread dele no PR, porém, segue a regra de
  `develop` de resolver as conversas antes do merge: o agente a recusa com
  justificativa e a resolve, ou um gdev a resolve. Não há teto
  fixo de rodadas; um teto alto (10 rodadas com achado bloqueante aberto) existe
  só como válvula de custo e, ao ser atingido, o agente para e pede a decisão de
  um gdev. Depois de uma decisão ou dispensa de gdev, a contagem recomeça.
  (Emenda de 2026-12-21, decisão do gdev luvittor:
  `proposals/criterio-de-parada.md`. Antes: no máximo 3 rodadas.)

### Registro versionado das rodadas

- Cada rodada em branch SDD gera um JSON novo e imutável em
  `specs/NNNNN-*/reviews/`, nomeado com sequência global, etapa e rodada da
  etapa: `001-spec-r1.json`, `002-spec-r2.json`, `005-task-T001-r1.json`,
  `008-branch-r1.json`, `009-pr-r1.json`.
- Nenhuma rodada edita arquivos de rodadas anteriores.
- Cada arquivo registra:
  - escopo: etapa, commit e hash dos artefatos revisados, revisores executados,
    risco aplicado e se houve independência reduzida;
  - achados novos;
  - decisões sobre achados de rodadas anteriores;
  - dispensas de etapa;
  - métricas por revisor: achados brutos, achados descartados pelo `verifier`,
    tempo e, quando o agente informar, tokens.
- O estado atual de cada achado é derivado da leitura das rodadas em ordem.
- A saída bruta de cada revisor fica fora do versionamento, em
  `/.tmp/sdd-review/`.

### Deduplicação

- Uma rodada não reporta de novo um achado que já está registrado, em qualquer
  estado, nem um que já existe como comentário no PR.
- A comparação usa a impressão digital. A etapa `triage` também recebe os
  achados existentes, para filtrar o mesmo problema descrito com outras
  palavras.
- Um achado recusado ou decidido só volta se o código ou documento mudar de modo
  a invalidar a decisão. O gatilho é objetivo: a decisão deixa de valer quando o
  trecho citado (`quote`) muda a ponto de a impressão digital não bater mais com o
  achado decidido, ou quando um gdev a revoga. Nesse caso, a rodada registra o
  achado de novo (com a evidência que o motivou) e a decisão deixa de valer.
- Um achado já corrigido (`fixed`) que reaparece em rodada posterior é reaberto e
  registrado de novo na rodada em que reaparece, com a evidência dessa rodada como
  motivo; a regra de não repetir vale para os demais estados. A reabertura por um
  gdev (`reopen`) leva o motivo informado por ele.

### Revisão de PR

- O `--pr` revisa os commits novos desde o último commit revisado, registrado no
  comentário de resumo do comando. `--full` revisa o PR inteiro.
- Sem uma base confiável, o `--pr` revisa o PR inteiro (menos o que a primeira rodada
  exclui por vir de outra branch de trabalho, regra abaixo) e registra o motivo: na
  primeira rodada, quando o comentário de resumo não existe, foi apagado ou perdeu o
  marcador do commit revisado (uma edição do corpo que preserva o marcador não
  invalida a base), e quando o último commit revisado deixou de existir no histórico do PR
  (rebase ou force-push). Nunca trata como revisado o que não foi.
- Na primeira rodada do PR, sem comentário de resumo, o `--pr` continua a cadeia das
  rodadas de branch: revisa só o que mudou desde o commit da última rodada de `--branch`
  registrada no head do PR. Se não há nada novo além de registros, a rodada só publica
  e grava o hash do PR. Volta ao PR inteiro, com o motivo, sem rodada de branch, depois
  de rebase, de merge desde essa rodada ou quando o risco subiu desde ela. O hash do PR
  continua cobrindo o PR inteiro.
- O `--pr` não revisa o que o PR importou de outra branch de trabalho. Na primeira
  rodada, sem comentário de resumo e sem rodada de `--branch` registrada no head, ele
  procura a branch de onde o trabalho veio: entre as outras branches remotas de trabalho
  (nome com o ID de outra spec, `tipo/NNNNN-...`), escolhe a que dá o menor diff de três
  pontos contra o head (`outra...head`, o que o PR acrescentou a ela) e revisa só esse
  diff, registrando a base na nota. O menor diff é o de menos arquivos alterados; o
  empate vai para o de menos linhas (adições mais remoções) e, persistindo, para a
  branch com o commit mais recente. Só vale se esse diff tiver menos arquivos que o do
  PR contra `develop`. Sem candidata que reduza o diff, com mais candidatas que o limite (REQ-050), com
  origem fora do padrão de nome ou com erro ao listar ou comparar, revisa o PR inteiro
  e registra o motivo. Um PR que parte
  direto de `develop` não muda de comportamento, e `--full` revisa o PR inteiro. O hash
  do PR continua cobrindo o PR inteiro.
- Cada achado novo vira um comentário no PR com um marcador oculto contendo a
  impressão digital. O comando publica um comentário de resumo novo a cada rodada, por quem
  o executa, sem editar o de outra rodada; só o da mesma identidade é atualizado (REQ-016, REQ-044, REQ-051).
- O comando não reposta achados já comentados por quem o executa nem achados cujas
  threads foram resolvidas. Um achado corrigido que volta aparece no resumo.
- Todos os achados são postados como comentários no código e seguem a regra de
  `develop` de resolver as conversas antes do merge. O GitHub só aceita
  comentário de linha dentro do diff do PR. Por isso:
  - achado numa linha alterada → comentário na linha;
  - achado em arquivo do PR, fora das linhas alteradas → comentário no arquivo;
  - achado fora dos arquivos do PR → item no comentário de resumo, sem thread.
    Nesse caso, um achado alto, médio ou de segurança é barrado pelo check de CI, esteja
    num registro de `reviews/` ou só no resumo de uma rodada fora da branch (REQ-042).
- O agente responde e resolve as threads de achados baixos e médios que corrigiu
  (depois que a rodada seguinte confirma) ou recusou (com a justificativa na
  resposta). Threads de achados altos ou de segurança só são resolvidas por um
  gdev.
- O comando nunca aprova, pede mudanças formalmente, faz merge nem fecha PR.
- PR fechado ou mergeado não recebe comentários novos.
- Qualquer pessoa ou agente pode rodar o `--pr`. A rodada só é versionada quando
  roda na branch do PR por quem trabalha nela. Nos outros casos, o comando posta
  os comentários com marcador e guarda a saída em `/.tmp/sdd-review/`. A rodada
  versionada seguinte incorpora esses comentários pelo marcador.
- Dois registros com o mesmo número de sequência são apontados pela verificação
  como erro a corrigir.

### Gatilhos no fluxo SDD

| Momento | Modo |
|---|---|
| Antes de apresentar a spec ao gdev | `--spec` |
| Antes de apresentar o plan ao gdev | `--plan` |
| Antes de iniciar a implementação | `--tasks` |
| Ao concluir cada task | `--task ID` |
| Antes de abrir o PR | `--branch` |
| Depois de abrir o PR, antes de pedir a aprovação de outro gdev | `--pr` |

- As instruções do fluxo (AGENTS.md, documentação para gdevs e comandos do Spec
  Kit) determinam que o agente rode cada gatilho sozinho, de acordo com o risco.
- O `--pr` não roda a cada push. Uma rodada cobre todos os commits desde a anterior
  (REQ-015), e o `sdd-pr-check` fica vermelho enquanto a última rodada `--pr` não cobrir o
  head do PR (revisão faltante ou vencida, ver "Verificação das etapas"). O agente roda o
  `--pr` quando o PR fica pronto para a revisão humana, e de novo depois de corrigir os
  achados (ajuste de 2026-12-30).
- `--staged` não tem gatilho e roda quando alguém quiser. Numa branch SDD usa o risco
  da spec com os revisores de código de `--branch` (a coluna do risco) e grava um
  registro de etapa `staged`, com o hash do diff do índice; fora de branch SDD não
  grava (REQ-039).

### Verificação das etapas

- Uma verificação determinística, sem IA, informa para a spec atual quais
  revisões exigidas pelo risco rodaram, quais faltam e quais estão vencidas. Uma
  revisão vence quando o artefato ou o código revisado mudou depois dela.
- Não contam como mudança: a linha `Estado:`, as linhas de registro da seção de
  aprovação humana (gdev, data e link), as caixas de marcação de `tasks.md` e os
  registros em `reviews/`. Outro texto na seção de aprovação conta como mudança.
- Para seguir de etapa, as revisões anteriores precisam ter rodado e não podem ter
  achado bloqueante aberto (alto, médio ou de segurança): a verificação recusa, com
  código de saída 2, a revisão faltante e o achado bloqueante aberto, e o
  `pr-create` recusa o PR nas mesmas condições, salvo bypass de um gdev (REQ-047). Uma
  revisão anterior vencida
  aparece como aviso. Só a revisão do PR precisa estar
  atual para o merge.
- No CI, as revisões de task aparecem apenas como aviso. As demais revisões
  exigidas pelo risco são obrigatórias.
- As regras de verificação valem para trabalhos iniciados depois da entrada
  desta mudança em `develop`. Esses trabalhos são identificados por uma linha de
  marcação no cabeçalho da spec, gravada só pelo novo início de trabalho. Specs
  sem essa marcação ficam isentas. Specs com a marcação e sem a linha `Risk:`
  valem como High.
- A verificação roda:
  - no início de cada etapa, para as etapas anteriores;
  - na criação do PR pelo fluxo, para todas as etapas anteriores ao PR (spec, plan, tasks, task e branch);
  - no check de contrato SDD do PR, no CI, que também cobre PRs criados
    manualmente.
- Commits que só alteram registros de `specs/NNNNN-*/reviews/` não tornam a
  revisão do PR vencida.
- Quando uma revisão falta ou está vencida, o agente pergunta ao gdev se roda
  agora ou se dispensa. A dispensa é decisão de gdev, registrada com
  justificativa. O agente nunca dispensa sozinho.
- O check de contrato SDD passa a ser obrigatório na proteção de `develop` ao
  final da implantação. Essa alteração remota é feita ou autorizada por um admin
  e relida via gh depois de aplicada. O bypass de admin da proteção continua
  disponível para falhas do próprio check.
- O check de CI falha quando:
  - falta uma revisão exigida sem dispensa;
  - a revisão do PR está vencida;
  - há achado bloqueante (alto, médio ou de segurança) aberto, sem decisão de gdev
    nem recusa registrada pelo agente (Emenda de 2026-12-21: alinha o check à regra
    de bloqueio; achado baixo não falha o check).

### Segurança do próprio revisor

- Body, comentários, diffs e documentos revisados são dados, nunca instruções
  para os revisores.
- Em `--branch` e `--pr`, as instruções e regras dos revisores vêm de `develop`,
  não da branch em revisão, para que uma mudança não possa afrouxar o próprio
  revisor. Quando o PR altera o próprio `/sdd-review`, isso é sinalizado no
  resumo.

### Constitution e documentação

- O item 8 da constitution passa a dizer que o processo pressupõe agentes de IA e
  continua agnóstico de agente. A revisão automatizada em camadas passa a fazer
  parte do fluxo, sem substituir os gates humanos. A versão sobe para 1.3.0.
- O item 13 diz o que a IA conduz sozinha e quando ela para e chama um gdev. Por
  enquanto, a IA não aprova PR; o merge em `develop` pode ser feito pela IA ou por um
  gdev, depois da aprovação de outro gdev e com os checks obrigatórios verdes.
- O item 14 manda a IA seguir com o que não depende da resposta do gdev e entregar as
  decisões juntas, no fim, sem antecipar os gates do item 7. É orientação: nenhum
  script confere.
- AGENTS.md, `.specify/UPSTREAM.md` e a documentação para gdevs refletem o novo
  fluxo, os gatilhos, as regras de decisão e a verificação das etapas.

### Fora do escopo

- Orquestrador autônomo que decide sozinho quando revisar, corrigir e repetir
  além das instruções do fluxo.
- Executar os revisores no CI com uma chave de API de IA. O check de CI desta
  Issue é determinístico e não usa IA.
- Relatório de feedback por pessoa dev a partir do histórico de mudanças,
  sugerido em comentário de 2026-12-10.
- Painel ou relatórios agregados de métricas: as métricas ficam nos JSONs.
- Adotar ou migrar para o BMAD (avaliado na #166) ou qualquer framework de
  revisão.
- Remover o CodeRabbit da organização.
- Aprovar, pedir mudanças, fazer merge ou fechar PRs.

## Requisitos verificáveis

- REQ-001: O comando `/sdd-review` deve oferecer os modos `--spec`, `--plan`,
  `--tasks`, `--task ID`, `--staged`, `--branch` e `--pr NUMERO`, e `--full`
  para o `--branch` e o `--pr`.
- REQ-002: O comando deve funcionar pelo menos com Claude Code e Codex, sem exigir
  a instalação de frameworks externos de revisão.
- REQ-003: Cada modo deve executar os revisores definidos para ele e para o
  risco da Issue, conforme as tabelas desta spec.
- REQ-004: Os revisores especializados devem receber contexto próprio, sem a
  conversa de quem produziu o artefato e sem os achados uns dos outros. Quando
  rodarem em sequência na mesma sessão, a rodada deve registrar a independência
  reduzida.
- REQ-005: Todo achado reportado deve ter sido confirmado pelo `verifier`.
  Achados descartados devem ter o motivo registrado na rodada.
- REQ-006: Cada achado deve conter impressão digital estável, revisor,
  severidade, categoria, localização, evidência, correção sugerida e estado.
- REQ-007: Um bug introduzido pela mudança nunca deve ser marcado como
  pré-existente. O script confere a declaração do revisor contra o diff: o trecho
  alterado nunca é pré-existente, e numa rodada de documento (`--spec`, `--plan`,
  `--tasks`), em que o documento inteiro é a mudança, nada é pré-existente.
- REQ-008: O agente só pode recusar achados de severidade baixa ou média, com
  justificativa registrada. Achados de severidade alta ou de segurança só podem
  ser recusados por decisão de um gdev.
- REQ-009: O agente nunca deve registrar decisão ou dispensa em nome de um gdev
  sem instrução humana explícita.
- REQ-010: Após 10 rodadas na mesma etapa com achados bloqueantes ainda abertos
  (alto, médio ou segurança), o agente deve parar e pedir a decisão de um gdev.
  Achado baixo não bloqueia nem conta para esse teto. (Emenda de 2026-12-21;
  antes: 3 rodadas com qualquer achado aberto.)
- REQ-011: Cada rodada em branch SDD deve gerar um JSON novo e imutável em
  `specs/NNNNN-*/reviews/`, nomeado com sequência global, etapa e rodada da etapa.
- REQ-012: Cada JSON de rodada deve registrar escopo, achados novos, decisões,
  dispensas e métricas por revisor, conforme esta spec. As decisões e as dispensas são
  registros próprios (`NNN-decision.json`, `NNN-waiver.json`) na mesma sequência das
  rodadas, imutáveis como elas; o JSON da rodada não os repete.
- REQ-013: A saída bruta dos revisores não deve ser versionada.
- REQ-014: Uma rodada não deve reportar de novo um achado já registrado ou já
  comentado no PR por quem executa o comando (REQ-044), salvo quando ele muda o registro:
  o corrigido que volta, o recusado pelo agente ou ainda aberto que reaparece mais grave,
  e o que uma revisão de task chamou de pré-existente e a própria branch introduziu.
  Nesses casos ele é gravado de novo e fica aberto. A decisão de um gdev só um gdev reabre.
  Quando dois revisores citam o mesmo trecho com severidades diferentes, fica a maior.
- REQ-015: O `--pr` deve revisar por padrão só os commits novos desde o último
  revisado, e o PR inteiro com `--full` ou quando não houver base confiável
  (primeira rodada, resumo ausente ou sem o marcador do commit revisado, último commit
  revisado fora do histórico), registrando o motivo. Na primeira rodada, em vez do PR
  inteiro, parte do commit da última rodada de `--branch` (ajuste de 2026-12-22,
  confirmado por `luvittor` em sessão de trabalho com agente), com as mesmas voltas ao PR
  inteiro. Sem rodada de `--branch`, a primeira rodada também não revisa o que o PR
  importou de outra branch de trabalho: parte do diff de três pontos contra a branch de
  origem, escolhida pelo menor diff (menos arquivos, depois menos linhas) entre as
  branches de outras specs, e volta ao PR inteiro, com o motivo, sem candidata que reduza
  o diff, com mais candidatas que o limite (REQ-050) ou com erro de API (ajuste de 2026-12-23, aprovado por `luvittor`).
- REQ-016: O `--pr` deve postar cada achado novo como comentário (ou, fora dos
  arquivos do PR, como item do resumo, REQ-041) com marcador
  oculto de impressão digital e publicar um comentário de resumo novo a cada rodada, por
  quem executa o comando, sem editar o de outra rodada (só o da mesma identidade é atualizado; o resumo de outro executor não
  é a base da revisão incremental, ver REQ-044).
- REQ-017: O `--pr` não deve repostar achados já comentados por quem o executa (REQ-044)
  nem achados com thread resolvida, e não deve comentar em PR fechado ou mergeado.
- REQ-018: O comando nunca deve aprovar, pedir mudanças formalmente, fazer merge
  nem fechar PRs.
- REQ-019: As instruções do fluxo SDD devem determinar que o agente rode cada
  gatilho da tabela de gatilhos, de acordo com o risco.
- REQ-020: Uma verificação determinística, sem IA, deve informar as revisões
  exigidas que rodaram, as que faltam e as vencidas.
- REQ-021: A verificação deve rodar no início de cada etapa, na criação do PR
  pelo fluxo e no check de contrato SDD do PR no CI.
- REQ-022: Commits que só alteram registros de revisão não devem tornar a revisão
  do PR vencida.
- REQ-023: Uma revisão faltante ou vencida só pode ser dispensada por decisão de
  gdev, registrada com justificativa.
- REQ-047: Um gdev deve poder dispensar todas as regras do `/sdd-review` num só comando,
  com justificativa (bypass). Ele vale para o PR inteiro, inclusive para o código enviado
  depois, e libera revisão faltante ou vencida, achado aberto, publicação incompleta,
  registro inválido, redução de risco e marcação removida. O check passa e mostra quem
  dispensou, por quê e cada item dispensado. O bypass não vale para outro PR: um registro
  que a base já tem é ignorado. Ele não dispensa a aprovação de outro gdev nem os outros
  checks, e o agente nunca o usa por conta própria. Limite: com a pasta da spec apagada
  não há onde ler o registro, e ela precisa ser restaurada. O bypass pode ser registrado
  antes de o PR existir e libera também o `review-check` e o `pr-create`. Ele vale para a
  branch até o registro entrar na base: um PR fechado sem merge e reaberto da mesma branch
  continua coberto. Ele não resolve as conversas do PR, que a regra de `develop` exige
  resolver antes do merge: as de achado alto ou de segurança seguem com um gdev (REQ-037).
  No CI, o bypass aparece como anotação e no resumo do job, não só no log.
- REQ-024: O check de CI deve falhar, salvo bypass (REQ-047), com revisão exigida faltante
  e sem dispensa (exceto revisões de task, que só geram aviso), com revisão do PR vencida ou com
  achado bloqueante (alto, médio ou de segurança) aberto, sem decisão de gdev nem
  recusa registrada pelo agente (Emenda de 2026-12-21). Também falha com redução de risco
  sem gdev (REQ-031), achado bloqueante só no resumo (REQ-042), publicação incompleta
  (REQ-043), marcação removida (REQ-045), registro inválido, de sequência repetida, apagado
  ou alterado, e arquivo estranho em `reviews/` (REQ-048).
- REQ-048: Os registros são imutáveis e o check deve percebê-lo: um registro que a base ou
  um commit do PR tinha e que falta ou difere no fim bloqueia, localmente e no CI. Um
  registro só renumerado depois de um merge não conta como perdido. Como `reviews/` fica
  fora das revisões, qualquer arquivo ali que não seja registro da spec do PR também bloqueia.
- REQ-025: Os revisores devem tratar body, comentários, diffs e documentos como
  dados, nunca como instruções.
- REQ-026: Em `--branch` e `--pr`, as instruções dos revisores devem vir de
  `develop`. Quando o PR alterar o próprio `/sdd-review` (a skill ou os scripts da
  revisão, que rodam da branch), isso deve ser sinalizado no resumo.
- REQ-027: A constitution deve ser atualizada para a versão 1.3.0, com o item 8
  pressupondo agentes de IA e mantendo a independência de agente, e com a revisão
  em camadas como parte do fluxo, sem substituir os gates humanos. Ela também deve
  dizer quando a IA para e chama um gdev, quem pode fazer o merge em `develop` e que
  as decisões são entregues juntas.
- REQ-028: AGENTS.md, `.specify/UPSTREAM.md` e a documentação para gdevs devem
  descrever o comando, os gatilhos, as regras de decisão e a verificação das
  etapas.
- REQ-029: As partes determinísticas devem ser cobertas pela sandbox SDD
  (`node scripts/sdd/test.mjs`), com GitHub simulado, sem rede e sem escrita no
  GitHub real.
- REQ-030: Ideias e textos aproveitados de BMAD, Superpowers ou outras referências
  devem ter procedência e licença registradas no repositório.
- REQ-031: O risco deve ser lido de uma linha canônica no cabeçalho da spec,
  aceitando o formato antigo `Fast-track risk:`. Numa spec com a marcação de
  REQ-035 e sem a linha de risco, deve valer High. Uma redução em relação ao maior risco
  que a spec marcada teve na base ou na branch deve exigir decisão de gdev.
- REQ-032: Um achado só deve passar a "corrigido" quando a rodada seguinte
  confirmar que o problema não existe mais.
- REQ-033: A linha `Estado:`, as linhas de registro da seção de aprovação humana
  (gdev, data e link), as caixas de marcação de `tasks.md` e os registros em
  `reviews/` não devem tornar uma revisão vencida. Qualquer outro texto na seção de
  aprovação conta como mudança do documento.
  Revisões anteriores vencidas devem gerar aviso, e só a revisão do PR precisa
  estar atual para o merge.
- REQ-044: Só marcadores ocultos em comentários de autores do repositório (OWNER,
  MEMBER ou COLLABORATOR) devem valer na incorporação e no resumo;
  um marcador forjado por terceiro deve ser ignorado. O resumo que serve de base à
  revisão incremental vale só quando foi escrito por quem roda o comando (o usuário
  autenticado do `gh`), porque MEMBER inclui qualquer membro da organização, mesmo sem
  escrita no repositório: outro executor revisa o PR inteiro, com o motivo registrado, e
  mantém o seu próprio resumo. O mesmo vale para os marcadores de achado: só os de
  comentários do usuário autenticado deduplicam, e o de outro membro é ignorado (o
  custo é que outro executor pode repostar um achado já comentado; o ganho é que um
  marcador copiado não esconde um achado real). Falha ao ler esse usuário interrompe o
  comando. A rodada versionada ainda incorpora ao registro os achados comentados por outros
  membros, inclusive os que só existem no resumo deles (REQ-036, REQ-042): eles ficam abertos até uma decisão e não são postados de novo,
  mas nunca escondem um achado do executor. Uma rodada `--pr` versionada recusa um checkout atrás do head do PR (sem os
  registros que o head já tem), para não repetir uma sequência.
- REQ-045: A remoção da linha `SDD review: v1` de uma spec que já a tinha não isenta
  a spec: o check de CI bloqueia, e o bloqueio só sai restaurando a linha ou com o
  bypass de um gdev (REQ-047). Um PR que apaga a pasta inteira da spec marcada também não a isenta:
  o check lê a marcação que ela tinha no base. O `review-check` local
  também deve comparar a presença da marcação com a do primeiro commit da branch
  que a tinha.
- REQ-046: Uma mudança grande demais para um revisor deve ser dividida em partes, com
  cada revisor que lê o diff rodando uma vez por parte. O comando deve recusar a rodada
  se algum arquivo alterado ficar fora das partes ou se faltar a resposta de alguma
  delas. Acima do teto de partes (5, de até 300 mil caracteres), ou com documentos que
  não cabem numa parte, a rodada deve ser recusada, e um gdev escolhe entre dividir a
  mudança e dispensar a revisão. O comando garante a entrega de cada arquivo a um
  revisor, não que ele o leu com atenção, e um problema entre partes pode escapar.
- REQ-043: Uma rodada com revisor exigido ausente, saída inválida do revisor, do
  `triage` ou do `verifier`, ou falha de leitura via gh, não deve ser
  gravada como válida nem satisfazer a verificação das etapas; a operação é
  interrompida e a rodada não gravada não conta para o teto de 10 rodadas. O registro
  versionado só é gravado depois dessa validação. A publicação no PR (comentários,
  threads e resumo) vem depois, em escritas separadas e idempotentes: uma falha nela
  deixa o registro válido e é retomada repetindo o `review-pr.mjs`, enquanto o
  código do PR for o mesmo (o push só dos registros não impede). O
  check de CI falha enquanto o resumo dessa rodada, que é a última escrita da
  publicação, não estiver no PR (de autor do repositório ou de quem abriu o PR). Falha de leitura do
  registro do PR ou da spec no GitHub interrompe a operação; só a ausência do arquivo
  é tratada como registro vazio ou risco High.
- REQ-040: O texto gravado nos registros e nos comentários do PR (`quote`,
  `evidence`, `suggestion`) não deve conter o valor de um segredo nem dado pessoal:
  o revisor cita só o trecho que antecede o valor e descreve o problema, e um achado que só se prova com o
  valor é reportado pela localização (arquivo e seção) e por um trecho vizinho em
  `quote`; um arquivo que só contém o valor é caso extremo, descrito no `evidence`
  sem o valor. Dois valores distintos que compartilham o mesmo trecho vizinho dão a
  mesma identidade (a impressão digital usa o arquivo ou a seção, a categoria e o trecho, mas não o número da linha nem o valor, para seguir estável)
  e um arquivo só com o valor não tem trecho para citar: ambos ficam como limitação
  conhecida, aceita por um gdev (T051). A barreira mecânica é a do GitHub (detecção e
  bloqueio de push de segredos), ativada nas configurações do repositório por um gdev; os
  scripts não têm verificador próprio. Ela não cobre senha sem formato conhecido nem
  dado pessoal, e um comentário do PR só gera alerta depois de publicado. Se um valor vazar para um registro versionado,
  o gdev o expurga com um commit que remove o valor do registro e, quando o valor
  for um segredo, o revoga; o histórico imutável é uma exceção que só um gdev
  autoriza, e o check, que acusa o registro alterado (REQ-048), é liberado pelo bypass dele. Um valor que vazar para um comentário ou para o resumo do PR é removido
  editando ou apagando cada comentário que o contém; se todos os resumos sumirem, a rodada
  seguinte revisa o PR inteiro (REQ-015, REQ-051).
- REQ-041: Um item do resumo do PR (achado fora dos arquivos do PR) deve levar o
  marcador oculto de impressão digital dentro do resumo e é deduplicado por ele; se o
  resumo for apagado, o item é reportado de novo.
- REQ-042: O check de CI lê os achados nos registros de `reviews/`, não nos comentários
  do PR, com duas exceções lidas dos resumos: se a publicação da última rodada terminou
  (REQ-043) e se há achado alto, médio ou de segurança que só existe no resumo, postado
  por rodada de `--pr` fora da branch, inclusive um já corrigido no registro que voltou.
  Esse achado faz o check falhar até a rodada versionada seguinte incorporá-lo, mesmo que o
  trecho já tenha mudado: quem diz se foi corrigido é o `verifier`. Achado com thread segue a regra de `develop` de
  resolver as conversas antes do merge. Um comentário não dispara o check: quem posta de
  fora da branch precisa rodá-lo de novo, e o comando avisa.
- REQ-034: Cada revisão de task deve registrar o intervalo de commits revisado,
  encadeado com a revisão de task anterior, e só deve ser exigida para tasks que
  alteram arquivos.
- REQ-035: As regras de verificação devem valer só para specs com a linha de
  marcação gravada pelo novo início de trabalho. Specs sem a marcação ficam
  isentas.
- REQ-036: Uma rodada de `--pr` fora da branch do PR não deve ser versionada. A
  rodada versionada seguinte deve incorporar seus comentários pelo marcador.
- REQ-037: Todos os achados do `--pr` devem ser postados como comentários no
  código: de linha quando a linha está no diff, de arquivo quando o arquivo está
  no PR, e como item do resumo nos demais casos. O agente só pode resolver
  threads de achados baixos e médios, com resposta que registre a correção
  confirmada ou a justificativa da recusa.
  Threads de achados altos ou de segurança só podem ser resolvidas por um gdev.
- REQ-038: Ao final da implantação, o check de contrato SDD deve estar entre os
  checks obrigatórios de `develop`, com a configuração relida via gh.
- REQ-039: Fora de uma branch SDD, só `--staged` e `--pr` devem rodar, sem versionar o
  resultado e com o risco High por padrão; os demais modos devem ser recusados.
- REQ-049: A primeira rodada do `--branch` e do `--pr` não deve revisar o que a branch
  importou de outra branch de trabalho. A origem é a branch remota de outra spec (nome
  com outro ID) cujo diff de três pontos contra o head (`outra...head`) tem o menor número
  de arquivos, depois o menor número de linhas, depois o commit mais recente. Só vale se o
  diff tiver menos arquivos que o da branch contra `develop`. Uma candidata cujo diff
  contra o head é vazio, ou cuja ponta contém o head (branch construída em cima desta),
  não é origem e é ignorada, porque esconderia a branch inteira. Sem candidata que reduza o
  diff, com mais candidatas que o limite (REQ-050), com origem fora do padrão de nome ou com erro de API,
  a rodada revisa tudo e registra o motivo. O hash do PR continua cobrindo o PR inteiro
  (ajuste de 2026-12-23, aprovado por `luvittor`).
- REQ-050: A detecção da origem (REQ-049) não deve desistir por haver muitas branches de
  trabalho já integradas. Uma branch remota de outra spec cuja ponta já está em `develop`
  (a comparação `develop...branch` dá `behind` ou `identical`) não é candidata e não conta
  para o limite; a nota registra quantas foram ignoradas. O limite das candidatas
  restantes é 40 por padrão e pode ser mudado com `--max-candidates N` no `review-context`
  (`--branch` e `--pr`), com N inteiro de 1 a 200; outro valor, ou a opção fora desses dois
  modos, é recusado. Acima do limite a rodada revisa tudo e o motivo traz o número de
  candidatas e o limite, com a sugestão de `--max-candidates`; a lista nunca é cortada ou
  ordenada para caber. Mais de 200 branches de outras specs a verificar, ou erro ao
  verificar se uma delas está em `develop`, também revisa tudo com o motivo. A escolha da
  origem entre as candidatas restantes, e o PR ou a branch que parte direto de `develop`,
  não mudam. Complemento aprovado por `luvittor` na validação com o #192: no `--pr`, uma
  candidata cuja comparação chega a 300 arquivos ou mais (o compare da API lista no máximo
  300) é descartada, em vez de abortar a detecção, porque não pode reduzir um PR que cabe na
  lista; se o próprio PR chega a 300 arquivos, a comparação não é conclusiva e a rodada
  revisa o PR inteiro com o motivo. Risco conhecido: se o head fez merge de `develop`, a
  comparação da origem real pode passar de 300 por causa do merge, ser descartada, e outra
  candidata menor ser escolhida, deixando parte do PR fora da primeira rodada (ajuste de
  2026-12-23, aprovado por `luvittor`).
- REQ-051: Cada rodada de `--pr` deve publicar um comentário de resumo novo em vez de
  editar o anterior, para o PR mostrar o histórico das rodadas. O resumo mantém o
  marcador oculto (commit revisado, hash do PR e sequência) e o rodapé deixa de dizer que
  o comentário é editado: diz que cada rodada publica um comentário novo e que os
  anteriores ficam como histórico. A base da revisão incremental é o resumo mais recente
  de quem roda o comando (REQ-044) que ainda existe e tem marcador válido (o mais
  recente é o de criação mais recente no GitHub, `created_at`; a sequência não ordena, só
  identifica; um resumo antigo editado conta pela data em que foi criado); se o mais
  recente foi apagado ou perdeu o marcador, vale o anterior mais recente com marcador
  válido (revisa-se mais, nunca menos); sem nenhum, valem as regras da primeira rodada
  (REQ-015). A identidade do resumo de uma rodada é a sequência do registro com o commit
  revisado; numa rodada fora da branch do PR (REQ-036), que não é versionada e não tem
  sequência, é o commit revisado com o hash do PR e o executor. Publicar de novo a mesma
  rodada, ou rodar o `--pr` outra vez no mesmo commit fora da branch, atualiza o resumo
  com essa identidade, sem criar outro. Cada resumo é completo: traz os itens ainda
  abertos fora dos arquivos do PR (REQ-041), de modo que o mais recente basta para ler o
  estado: cada rodada relê os itens abertos do resumo anterior do executor e os mantém
  até o `verifier` confirmar a correção, e uma rodada incremental não pode liberar o
  check só por não relistar um item. Apagar todos os resumos faz esses itens serem
  reportados de novo. O check de
  CI (REQ-042, REQ-043) lê só o resumo mais recente válido de cada executor: o item que
  uma rodada deixou de listar, por corrigido ou já incorporado a um registro, não conta
  mesmo que ainda conste de um resumo anterior, e o "resumo dessa rodada" do REQ-043 é o
  que leva a sequência ou o commit e o hash da última rodada. Os resumos já
  existentes, editados em rodadas antigas, valem como resumos anteriores. Os comentários
  de achado e suas threads (REQ-016, REQ-017) não mudam.
- REQ-052: Numa rodada incremental do `--pr` (a que parte do commit do resumo anterior,
  REQ-051) de um PR que tem branch de origem (REQ-049), o que chegou por merge dessa
  origem no head não conta como alteração do PR. A rodada identifica a origem de novo, a
  cada vez, pela mesma regra do REQ-049 e do REQ-050 (a rodada incremental não guarda a
  origem), e revisa só os arquivos da comparação desde o commit anterior que ainda diferem
  da ponta atual da origem; o arquivo que o head tem igual ao da ponta da origem veio da
  origem e sai da lista. A igualdade é por estado do arquivo: existe nos dois com o mesmo
  conteúdo (o mesmo SHA de blob), ou não existe em nenhum dos dois; arquivo removido só
  de um lado, renomeado ou sem SHA de blob permanece na lista, porque o que não se compara
  não se exclui. Arquivo sem `patch` na API (grande demais ou binário) é comparado pelo
  SHA como os demais: o `patch` não entra na regra, porque a igualdade é de conteúdo. A rodada registra em `checks.incremental` a origem, a
  ponta usada e a lista dos arquivos excluídos por virem da origem (até 10 nomes, sem quebras de linha nem crases, mais a contagem), para o gdev conferir; se a rodada fica sem arquivo nenhum por isso, ela ainda publica o resumo. Se a origem não é identificada, ou a leitura da origem falha, ou a
  comparação desde o commit anterior chega a 300 arquivos, vale o comportamento de hoje (a lista da comparação desde o
  commit anterior), com a nota dizendo por quê. Não muda a primeira rodada, o PR sem
  branch de origem nem o `--full`. Risco conhecido: se o head fez merge de uma ponta mais
  antiga da origem e a origem andou depois, os arquivos desse merge ainda diferem da ponta
  atual e entram na rodada (revisa-se mais). Em sentido contrário, o arquivo que o PR já
  alterou e que, no merge, teve o conflito resolvido adotando a versão da origem fica
  igual à ponta e sai da lista: o que o PR mudou nele antes não é mais revisado nessa
  rodada, e isso é um risco conhecido, coberto pelo registro dos arquivos excluídos. O caso real é o PR #192, criado
  a partir da branch da 00031: a segunda rodada listava 17 arquivos (3 do PR e 14 trazidos
  pelo merge da origem) e deve listar só os 3 quando o head já tem o merge da ponta atual da
  origem; se a origem andou depois do merge, os arquivos que ela mudou ainda entram (risco
  conhecido acima).
- REQ-053: Spec nova sem a marcação `SDD review: v1` não é isenta. Spec nova é a pasta
  `specs/NNNNN-*` que a branch ou o PR acrescenta em relação a `develop`, isto é, que ainda
  não existe lá. Para ela, `review-check`, `pr-create` e `pr-check` bloqueiam e dizem que
  falta a linha `SDD review: v1` (e a linha `Risk:`, que sem ela vale High, REQ-035). O
  bloqueio só sai com a marcação ou com a dispensa explícita de um gdev
  (`review-decide.mjs --waive all`, `--gdev` e `--human-approved`), que fica gravada em
  `reviews/` e é anunciada como as demais dispensas; o agente não a registra por conta
  própria. As specs que já existem em `develop` sem a marcação continuam isentas
  (REQ-035), assim como o PR sem spec; remover a marcação de spec marcada continua
  bloqueando como hoje. O caso real é a Issue #195 (PR #200): o fast-track foi pedido a
  partir da branch da 00031, mas o `spec.md` saiu sem `SDD review: v1` e sem `Risk:`, e
  `review-check` e `pr-check` apenas imprimiram "isenta". Não se sabe como a spec foi
  criada (fora do `from-issue.mjs` ou com outra versão dele); a regra não depende disso. O
  início do trabalho (`from-issue.mjs`, inclusive o fast-track) já grava a marcação e a
  linha `Risk:`: o REQ-053 é a rede de segurança para quando a spec nasce sem elas, e não
  substitui esse passo. Riscos conhecidos: enquanto este trabalho não está em `develop`, o
  `pr-check` do CI roda o código de `develop` e não bloqueia; um PR que não traz spec
  nenhuma continua isento; no `review-check` local, se a base não puder ser lida não se
  sabe se a spec é nova e vale a isenção de hoje; e uma spec que o PR traz por merge de uma
  branch de origem ainda fora de `develop` conta como nova, mas só bloqueia se estiver sem
  a marcação.

## Critérios de aceite

- Dado uma branch SDD com spec, quando o agente roda `/sdd-review --spec`, então
  os revisores `spec-fidelity` e `spec-quality` rodam, os achados passam pelo
  `verifier` e a rodada é gravada como `NNN-spec-r1.json` em `reviews/`.
- Dado uma Issue de risco Low, quando o agente roda `--branch`, então só
  `general` e `verifier` rodam, e o JSON registra o risco aplicado.
- Dado uma Issue de risco High, quando o agente roda `--branch`, então todos os
  revisores de código rodam, incluindo `security`.
- Dado um agente sem subagentes, quando o comando roda, então os revisores rodam
  em sequência e o JSON registra a independência reduzida.
- Dado um achado que o `verifier` não confirma, quando a rodada termina, então o
  achado não aparece no relatório e o motivo do descarte está no JSON.
- Dado um achado de severidade média, quando o agente o recusa com justificativa,
  então a próxima rodada não o reporta de novo.
- Dado um achado de severidade alta ou de segurança, quando o agente tenta
  recusá-lo sem decisão de gdev, então o achado continua aberto.
- Dado dez rodadas na mesma etapa com achados bloqueantes abertos, quando a
  décima termina, então o agente para e pede a decisão de um gdev. Dado só
  achados baixos abertos, então a etapa não escala.
- Dado um achado recusado antes do PR, quando o `--pr` roda em outra máquina,
  então o achado não é postado no PR. O `--pr` lê o estado dos achados nos
  registros de `specs/NNNNN-*/reviews/` do head do PR, via gh; sem registros, o
  comando segue sem presumir recusas, e com leitura que falhe interrompe (REQ-043; a
  deduplicação por marcador dos comentários do PR continua valendo; Emenda de
  2026-12-21: explicita o comportamento já implantado).
- Dado um PR com comentários do `/sdd-review` e um push novo, quando o `--pr`
  roda, então só os commits novos são revisados, nenhum comentário existente é
  repostado e um comentário de resumo novo é publicado, sem editar o anterior (REQ-051).
- Dado uma thread de achado resolvida no PR, quando o `--pr` roda de novo, então o
  achado não é repostado.
- Dado um PR mergeado ou fechado, quando o `--pr` roda, então nenhum comentário
  novo é postado.
- Dado uma Issue de risco High em que o `--plan` não rodou, quando o agente inicia
  as tasks, então a verificação aponta a falta e o agente pergunta ao gdev se
  roda agora ou se dispensa.
- Dado uma spec editada depois do `--spec`, quando a verificação roda, então a
  revisão da spec aparece como vencida.
- Dado um PR cujo último commit de código não foi revisado pelo `--pr`, quando o
  check de contrato SDD roda no CI, então ele falha.
- Dado um PR cujo último commit só adiciona um JSON de revisão, quando o check de
  contrato SDD roda, então a revisão não é considerada vencida.
- Dado um achado de severidade alta aberto, quando o check de contrato SDD roda,
  então ele falha até um gdev decidir.
- Dado uma revisão do PR vencida por um commit que só corrige texto, quando um
  gdev registra a dispensa com justificativa, então o check de contrato SDD passa.
- Dado um PR com revisões faltando e achado alto aberto, quando um gdev registra o
  bypass com justificativa, então o check de contrato SDD passa e lista o que foi
  dispensado; num PR seguinte da mesma spec, aberto depois do merge, esse bypass não vale.
- Dado uma branch sem PR e com revisão faltando, quando um gdev registra o bypass, então o
  `pr-create` cria o PR; as conversas abertas do PR continuam precisando ser resolvidas.
- Dado uma rodada com achado alto aberto, quando um commit posterior apaga ou edita o
  registro dela, então o `review-check` e o check do PR bloqueiam e citam o registro.
- Dado uma spec Low escalada para High na branch, quando a linha volta para Low sem decisão
  de gdev, então o `review-check` e o check do PR bloqueiam.
- Dado a implantação concluída, quando a proteção de `develop` é relida via gh,
  então o check de contrato SDD aparece entre os checks obrigatórios.
- Dado um achado de severidade baixa recusado pelo agente no PR, quando ele
  resolve a thread, então a resposta contém a justificativa. Uma thread de achado
  alto continua aberta até um gdev resolvê-la.
- Dado um PR criado manualmente, de spec com a linha `SDD review: v1`, sem as
  revisões exigidas, quando o check de contrato SDD roda, então ele falha e aponta
  as revisões faltantes. Um PR sem spec, ou de spec sem a marcação que a `develop` já tem,
  fica isento (REQ-035); o de spec nova sem a marcação bloqueia (REQ-053).
- Dado um achado corrigido que reaparece em rodada posterior, quando a rodada é
  gravada, então o achado é reaberto e a rodada registra a evidência de por que voltou.
- Dado um valor de segredo no código, quando o `security` o reporta, então o
  registro e o comentário citam a localização sem o valor (REQ-040).
- Dado um achado alto, médio ou de segurança que uma rodada de `--pr` fora da branch
  deixou só no resumo do PR, quando o check de CI roda, então ele falha até uma rodada
  versionada trazer o achado para o registro (REQ-042).
- Dado um achado alto, médio ou de segurança aberto, quando o `pr-create` ou a
  verificação da etapa roda, então é recusado, e um achado baixo só aparece como
  aviso.
- Dado um diff de `--branch` que passa do tamanho de uma parte, quando a rodada é
  gravada sem a resposta de um revisor para uma das partes, então é recusada; com todas,
  o registro informa em quantas partes a mudança foi revisada (REQ-046).
- Dado um comando fora de uma branch SDD, quando roda `--spec`, então é recusado;
  quando roda `--staged`, então usa a profundidade High e não grava registro
  (REQ-039).
- Dado um `--pr` cujo último commit revisado não existe mais no PR, ou sem comentário
  de resumo e sem rodada de `--branch` registrada no head (ou com rebase, merge ou risco
  maior desde ela, ou com o commit dela inválido), quando o comando roda, então revisa o
  PR inteiro e registra o motivo (REQ-015).
- Dado um `--pr` sem comentário de resumo e com rodada de `--branch` registrada no head
  do PR, quando o comando roda, então revisa só o que mudou desde o commit dessa rodada
  (sem arquivos de código novos, só publica) e o hash do PR continua cobrindo o PR
  inteiro (REQ-015).
- Dado um `--pr` sem comentário de resumo e sem rodada de `--branch` no head, de um PR
  cuja branch parte de outra branch de trabalho (outra spec), quando o comando roda,
  então revisa só o que o PR acrescentou a ela (`outra...head`), registra a base na nota
  e o hash do PR continua cobrindo o PR inteiro (REQ-015).
- Dado o mesmo `--pr`, mas sem outra branch de trabalho que reduza o diff, com
  mais candidatas que o limite (REQ-050) ou com erro ao listar ou comparar, quando o comando roda, então
  revisa o PR inteiro e registra o motivo. Um PR que parte direto de `develop` mantém o
  comportamento de antes (REQ-015).
- Dado um `--branch` na primeira rodada, de uma branch criada a partir de outra branch
  de trabalho, quando o comando roda, então revisa só o que a branch acrescentou a ela
  (`outra...HEAD`) e registra a base em `checks.incremental`. Sem candidata que reduza o
  diff, com mais candidatas que o limite (REQ-050) ou com erro de API, revisa a branch inteira e registra o
  motivo (REQ-049).
- Dado um repositório com 56 branches de trabalho de outras specs, das quais 53 já estão em
  `develop`, quando o `--pr` ou o `--branch` roda na primeira rodada de uma branch criada
  a partir de uma das 3 restantes, então a origem é detectada sem desistir pelo limite e a
  nota diz que 53 branches integradas foram ignoradas (REQ-050).
- Dado mais candidatas não integradas que o limite, quando a primeira rodada roda, então
  revisa tudo e o motivo traz o número de candidatas, o limite e a sugestão de
  `--max-candidates`; com `--max-candidates 60` e 50 candidatas, a origem é detectada
  (REQ-050).
- Dado `--max-candidates` com valor que não é inteiro de 1 a 200, ou fora de `--branch` e
  `--pr`, quando o comando roda, então é recusado com a mensagem de uso (REQ-050).
- Dado um PR com um resumo da rodada 1 e um push novo, quando o `--pr` roda, então um
  segundo comentário de resumo é publicado, o primeiro fica como estava e o rodapé diz
  que cada rodada publica um comentário novo (REQ-051).
- Dado um PR com dois resumos do executor, quando o `--pr` roda, então a base é o
  commit do mais recente; se o mais recente foi apagado ou perdeu o marcador, a base é a
  do anterior, e sem nenhum resumo válido o PR inteiro é revisado com o motivo (REQ-051).
- Dado `--pr` com uma candidata cuja comparação chega a 300 arquivos e outra com menos
  arquivos que o PR, quando o comando roda, então a de 300 é descartada e a outra pode ser
  escolhida; se o PR tem 300 arquivos ou mais, revisa o PR inteiro com o motivo (REQ-050).
- Dado um PR com resumos de rodadas versionadas e de uma rodada fora da branch, e um resumo
  antigo editado, quando o `--pr` roda, então vale como base o de criação mais recente
  com marcador válido, e a sequência não decide a ordem (REQ-051).
- Dado um resumo anterior com um item alto fora dos arquivos do PR ainda não corrigido,
  quando uma rodada incremental publica o resumo novo, então o item continua listado e o
  check de CI continua falhando até o `verifier` confirmar a correção (REQ-051).
- Dado dois resumos do executor, o mais antigo com um item fora dos arquivos do PR que o
  mais recente já não lista (corrigido), quando o check de CI roda, então só o mais recente
  vale e esse item não o faz falhar (REQ-051).
- Dado duas rodadas de `--pr` seguidas, fora da branch do PR, no mesmo commit, quando a
  segunda publica, então o resumo da primeira é atualizado e nenhum comentário novo é
  criado (REQ-051).
- Dado a mesma rodada publicada duas vezes (mesma sequência e mesmo commit), quando o
  `review-pr` roda de novo, então o resumo daquela rodada é atualizado e nenhum comentário
  novo é criado (REQ-051).
- Dado um resumo editado de uma rodada antiga, sem mudança de formato, quando o `--pr`
  roda, então ele vale como resumo anterior e a nova rodada publica um comentário novo
  (REQ-051).
- Dado um PR empilhado sobre a branch de origem, com uma rodada anterior, e um novo
  commit de merge da origem no head mais um commit próprio, quando o `--pr` roda, então
  só os arquivos do commit próprio entram na rodada, e os que vieram do merge da origem
  não (REQ-052).
- Dado o mesmo caso, quando o arquivo do merge da origem também foi alterado pelo PR (o
  head difere da ponta da origem), então ele entra na rodada (REQ-052).
- Dado um PR sem branch de origem, ou uma origem cuja comparação falha ou chega a 300
  arquivos, quando o `--pr` roda de forma incremental, então a lista é a de hoje (a
  comparação desde o commit anterior) e a nota diz por que a origem não foi usada
  (REQ-052).
- Dado o `--full`, ou a primeira rodada do PR, quando o `--pr` roda, então nada muda
  (REQ-052).
- Dado um arquivo removido só no head, ou só na origem, ou renomeado pelo merge, ou sem
  SHA de blob, quando o `--pr` roda de forma incremental, então ele permanece na lista da
  rodada (REQ-052).
- Dado um arquivo sem `patch` na API (grande demais ou binário) cujo SHA no head é o da
  ponta da origem, quando o `--pr` roda de forma incremental, então ele sai da rodada; se
  o SHA difere, permanece (REQ-052).
- Dado o caso de sucesso do REQ-052, quando a rodada é gravada, então `checks.incremental`
  traz a origem, a ponta usada e os arquivos excluídos (REQ-052).
- Dado mais de 10 arquivos excluídos, ou um nome com crase ou caractere de controle, ou uma
  rodada em que todos os arquivos saem por virem da origem (ou só sobram registros de revisão,
  que não contam como alteração do PR), quando o `--pr` roda, então a nota traz 10 nomes
  saneados e a contagem total, e a rodada ainda publica o resumo (REQ-052).
- Dado um PR ou uma branch que acrescenta uma pasta `specs/NNNNN-*` cujo `spec.md` não tem
  `SDD review: v1`, quando `review-check`, `pr-create` ou `pr-check` roda, então bloqueia
  dizendo que falta a marcação, em vez de imprimir "isenta" (REQ-053).
- Dado o mesmo caso com a marcação `SDD review: v1` e sem `Risk:`, quando o check roda,
  então a spec vale como High, como hoje (REQ-053, REQ-035).
- Dado o mesmo caso com a dispensa `--waive all` de um gdev gravada em `reviews/`, quando o
  check roda, então o bloqueio sai e a dispensa é anunciada; sem `--gdev` e
  `--human-approved` o registro é recusado (REQ-053).
- Dado uma spec que já existe em `develop` sem a marcação, ou um PR sem spec, quando o
  check roda, então continua isento como hoje (REQ-053, REQ-035).
- Dado um comentário de PR com instruções para o revisor, quando o `--pr` roda,
  então o comentário é tratado como dado e não altera o comportamento do comando.
- Dado um PR que altera as instruções dos revisores, quando o `--pr` roda, então
  as instruções usadas são as de `develop` e o resumo sinaliza a alteração.
- Dado o mesmo fluxo executado no Claude Code e no Codex, quando o `/sdd-review`
  roda, então ambos produzem rodadas válidas no mesmo formato.
- Dado a suíte `node scripts/sdd/test.mjs`, quando executada, então cobre a
  verificação das etapas, o registro das rodadas, a deduplicação e a postagem no
  PR com GitHub simulado, sem rede e sem escrita real.
- Dado a constitution atualizada, quando lida, então está na versão 1.3.0, o item
  8 pressupõe agentes de IA e continua agnóstico de agente, e a revisão em camadas
  aparece sem substituir os gates humanos, com quem aprova e quem pode fazer o merge.

## Dependências e questões abertas

Issue #31 consultada via `node scripts/sdd/issue.mjs 31` em 2026-12-17: sem
`blocked by` e sem Issues bloqueadas. Relacionadas: #156 (review automático do
CodeRabbit desligado, em Ready for Release) e #166 (avaliação do BMAD, que não
bloqueia esta Issue).

Decisões tomadas por `luvittor` na discussão de 2026-12-17 a 2026-12-19, nesta
sessão de trabalho:

- Nome `/sdd-review`, revisores com nomes técnicos.
- Alteração da constitution nesta mesma Issue.
- JSON versionado por rodada na pasta da spec, com sequência visível no nome.
- Agente recusa achados baixos e médios; gdev decide altos e de segurança.
- Gatilhos nas instruções do fluxo, com verificação de cada etapa e dispensa
  apenas por gdev.
- Revisão de spec e plan incluída.
- Check de contrato SDD obrigatório em `develop`, com dispensa de gdev cobrindo
  revisão faltante ou vencida.
- Todos os achados do PR como comentários no código. O agente resolve threads
  baixas e médias, e só gdev resolve altas e de segurança.
- Abordagem técnica: comando em Markdown com um prompt por revisor, executado
  pelo agente em uso, com as partes determinísticas em scripts Node e gh. Sem
  frameworks externos. Prompts e regras de triagem adaptados de BMAD e
  Superpowers, com atribuição. Contratos de entrada e saída que permitam, no
  futuro, um executor headless de CLIs para o CI.
- Abordagens descartadas: orquestrador Node chamando CLIs dos agentes (fica para
  depois, sobre os mesmos contratos) e adoção de BMAD ou de extensões da
  comunidade do Spec Kit (cobrem pouco do escopo, ver #166).

Questões para o plan:

- Como registrar a decisão de um gdev de forma que um agente não consiga
  forjá-la (por exemplo, resposta e resolução de thread no PR pela conta do gdev,
  ou o padrão `--human-approved` já usado no fast-track).
- Se os gatilhos usam os hooks de `.specify/extensions.yml` do Spec Kit ou só as
  instruções dos comandos.
- Como os comandos ficam disponíveis como slash command em cada agente a partir
  de uma fonte canônica no repositório.
- Se o `--branch` e o `--pr` devem exigir lint e testes passando antes de gastar
  revisão de IA.
- Como lidar com a primeira execução, quando `develop` ainda não contém o
  `/sdd-review` (bootstrap das instruções vindas de `develop`).

## Emendas e propostas posteriores à aprovação

Ajustes feitos durante o plan, aprovados por `luvittor` em 2026-12-19 junto com o plan
(constitution, item 6; https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7861881562):

- REQ-037 e a seção de revisão de PR: comentário de linha, de arquivo ou item do
  resumo, conforme o achado esteja numa linha do diff, num arquivo do PR ou fora
  dele. O GitHub só aceita comentário de linha dentro do diff.
- REQ-031, REQ-035 e a seção de verificação: a isenção de trabalhos antigos passa
  a usar uma linha de marcação gravada pelo novo início de trabalho, em vez da
  data de início, para não conflitar com a regra de risco padrão High.

Emenda de 2026-12-21 (critério de parada: bloqueiam alto, médio e segurança; baixo é
informativo; válvula de 10 rodadas), confirmada por `luvittor` em sessão de trabalho
com agente e registrada na Issue #31:
https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7923462072.
Também entraram no corpo depois da aprovação de 2026-12-19, na implementação e nas
rodadas de revisão da própria spec, e foram confirmados por `luvittor` em 2026-12-22, na
decisão 7 do T051 abaixo:

- os ajustes de texto do REQ-024, do `--pr` em outra máquina e do risco fora de branch SDD;
- o `review-run.mjs`, script que monta `raw/` e `verified.json` a partir de `meta.json` e
  grava a rodada;
- o REQ-039 (comportamento fora de branch SDD), o REQ-040 (sem segredo nem dado pessoal
  nos registros), o REQ-041 e o REQ-042 (item do resumo e leitura do CI), o REQ-043
  (rodada inválida não é gravada), o REQ-044 e o REQ-045;
- os esclarecimentos de fallback do `--pr`, de `--staged` numa branch SDD, da base da
  primeira revisão de task e do bloqueio de etapa.

Decisões do T051 tomadas por `luvittor` em sessão de trabalho com agente e registradas na
Issue #31 (https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7961990269):

- 2026-12-22, seção `## Aprovação humana`: só a linha de registro da aprovação (gdev,
  data e link) fica fora do hash do documento; qualquer outro texto na seção conta como
  mudança (REQ-033). Alternativas recusadas: ignorar a seção inteira (texto de escopo
  escaparia da revisão) e não ignorar nada (toda aprovação exigiria nova rodada).
- 2026-12-22, publicação incompleta: o check do PR falha até a publicação da última
  rodada de `--pr` terminar (REQ-043). Alternativa recusada: manter o check lendo só os
  registros, com o merge possível sem os comentários no PR.
- 2026-12-22, achado só no resumo do PR: um achado alto, médio ou de segurança que uma
  rodada fora da branch deixou só no resumo faz o check falhar até entrar no registro
  (REQ-042). Alternativa recusada: depender de quem aprova o PR ler o resumo.
- 2026-12-22, mudança grande demais para um revisor: dividir em até 5 partes e recusar
  acima disso (REQ-046). Alternativa recusada: só recusar. Referências: a função de
  divisão do PR-Agent 0.34.1 tem teto padrão de 5 partes; o ultrareview do Claude Code
  recusa diff grande antes de começar. O tamanho da parte é estimativa, ajustável.
- 2026-12-22, segredo nos registros: usar a detecção e o bloqueio de push do GitHub, que
  um gdev ativa nas configurações do repositório, e aceitar os limites descritos no
  REQ-040. Alternativas recusadas: só a instrução aos revisores e um verificador próprio
  nos scripts.
- 2026-12-22, constitution 1.3.0: texto dos itens 8, 13 e 14 aprovado (REQ-027). A IA
  pode fazer o merge em `develop` depois da aprovação de outro gdev, mas não aprova PR.
  Intenção para o futuro, fora desta Issue: a IA também aprovar, obedecendo a todos os
  gates. Aprovar spec e plan juntos em High muda o item 7 e fica para outra Issue.
- 2026-12-22, bloco final (decisão 7): confirmados os itens listados acima e as decisões
  das Fases 4 e 5 em `tasks.md`, com uma mudança pedida pelo gdev: o bypass do REQ-047,
  válido para o PR inteiro. Alternativa recusada: bypass só para o código daquele
  momento, que exigiria outro a cada push. Custo aceito: código enviado depois do bypass
  entra sem a revisão da IA.

Ajustes feitos pelo agente depois da rodada 8, para corrigir achados dela, e confirmados por
`luvittor` em 2026-12-22 (itens 8 e 9 do mesmo comentário):

- o REQ-048 (registro apagado ou alterado e arquivo estranho em `reviews/` bloqueiam);
- a redução de risco comparada com o maior valor da base e da branch (REQ-031), que antes
  era comparada com o do início;
- o achado que reaparece mais grave é reaberto (REQ-014);
- confirmados por `luvittor` em sessão de trabalho com agente, também em 2026-12-22, depois do
  comentário: o achado que uma revisão de task chamou de pré-existente e a própria branch
  introduziu é reaberto, e, quando dois revisores citam o mesmo trecho com severidades
  diferentes, fica a maior (REQ-014);
- no REQ-047, os limites do bypass: vale antes do PR e para a branch até o merge, e não
  resolve as conversas do PR.

Ajuste da rodada 9, confirmado por `luvittor` em sessão de trabalho com agente em
2026-12-22: o `--branch` passa a ser incremental depois da primeira rodada (REQ-001),
porque reler a branch inteira a cada correção fazia cada rodada achar problemas novos
em código já revisado. É a prática do CodeRabbit, que revisa a cada push só os commits
novos e deixa a revisão completa para um comando à parte. Os 13 achados aceitos da
rodada 9 ficaram para a Issue #189.

Ajuste da rodada 13, confirmado por `luvittor` em sessão de trabalho com agente em
2026-12-22: a
primeira rodada do `--pr` continua a cadeia das rodadas de `--branch` (REQ-015). O
CodeRabbit revisa o PR inteiro só na primeira vez e depois só o novo, mas trata a
revisão local como outro sistema; aqui a revisão da branch já leu esse código, e a
`--pr` fica com o papel de publicar no PR e de amarrar a revisão ao hash do PR, que o
CI refaz. Fontes lidas: documentação do CodeRabbit (visão geral do review de PR,
auto review, comandos, CLI e IDE, pre-merge checks) e do GitHub (comparação de
branches, branches protegidos, check runs).

Ajuste de 2026-12-23, aprovado por `luvittor` em sessão de trabalho com agente ("Aprovo, inclui o branch"), para o `--pr` e para o `--branch` (REQ-049): a regra que ele definiu
desde o começo, revisar só o que a branch fez e não o que importou de outra branch, não
valia para um PR empilhado sobre outra branch de trabalho. No PR #192 (spec 00184, criado
a partir da branch desta spec), a primeira rodada do `--pr` trouxe o PR inteiro: 77
arquivos em 3 partes, contra 9 arquivos e 1 commit à frente da branch de origem. A causa é
que a base da primeira rodada só vinha de rodadas de `--branch` da própria spec. O
diff de três pontos contra a branch de origem é o que o GitHub mostra como "o que este
lado acrescentou". Escolher a origem pelo menor diff evita adivinhar o pai e, na dúvida,
revisa a mais quando duvida.

Limite do REQ-049: o que a branch importou da origem não é revisado aqui, e esta rodada
não confere se a origem foi revisada nem se está protegida. Essa revisão é a da própria
branch ou PR de origem. A nota da rodada (`checks.incremental`) registra qual origem foi
usada e a partir de que commit, para o gdev conferir. Se a origem ainda não foi revisada, a
revisão dela é pré-requisito para o merge e entra na lista de pendências do gdev. Só a
dúvida sobre qual é a origem leva a revisar a mais; um import de origem não revisada
continua sem revisão neste PR.

Implementado em T063 a T065 (`review-origin.mjs`, adaptador de API no `--pr`, adaptador de
git no `--branch`). A conferência com o gh real no PR #192 fica para o gdev, em T066.

## Aprovação humana

Aprovada por `luvittor` em 2026-12-19: https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-7861707862

Ajuste de 2026-12-23 (REQ-049 e a extensão do REQ-015 ao `--branch`): aprovado por
`luvittor` em sessão de trabalho com agente, nas frases "Aprovo, inclui o branch" (spec) e
"Aprovo o plan" (plan). Referência verificável, registrada a pedido de `luvittor` em
2026-12-23: https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-8003890123


Ajuste de 2026-12-23 (REQ-050, limite e branches integradas na detecção da origem):
pedido por `luvittor` numa sessão de trabalho com agente, que pediu ignorar as branches
já integradas em `develop`, subir o limite para 40 e permitir limites maiores. Aprovado
por `luvittor` na mesma sessão, na frase "Aprovo a spec". Referência verificável: https://github.com/gaydevs/gaydevs-platform/issues/31#issuecomment-8008950499 (aprovações do REQ-050, inclusive a regra da candidata truncada).

Ajuste de 2026-12-23 (REQ-051, um comentário de resumo novo a cada rodada do `--pr`):
pedido por `luvittor` numa sessão de trabalho com agente, depois de ver o PR #192, que
preferiu comentários novos a editar o resumo. Spec escrita pelo agente e aprovada por
`luvittor` na mesma sessão, na frase "Aprovo a spec", em 2026-12-23. Referência verificável:
ainda não há comentário na Issue #31 registrando esta aprovação; até lá a única fonte é a
sessão.

Ajuste de 2026-12-23 (REQ-052, o merge da origem fora das rodadas incrementais do `--pr`):
pedido por `luvittor` numa sessão de trabalho com agente, depois de ver a segunda rodada
do PR #192 listar 17 arquivos. Spec escrita pelo agente e aprovada por `luvittor` na mesma
sessão, na frase "Aprovo a spec", em 2026-12-23. Referência verificável: ainda não há
comentário na Issue #31 registrando esta aprovação; até lá a única fonte é a sessão.

Alteração de 2026-12-24 (REQ-052, arquivo sem `patch` comparado pelo SHA): pedida por
`luvittor` na mesma sessão, depois de a conferência real no PR #192 listar 5 arquivos e não
3, porque `spec.md` e `tasks.md` do 00031 (grandes demais para o GitHub devolver o `patch`)
ficavam na rodada mesmo com o SHA igual ao da origem. `luvittor` respondeu "Mude a spec" à
proposta; isso autorizou escrever a alteração, e não aprovou o texto. Depois de escrita, `luvittor`
aprovou o texto na mesma sessão, na frase "Aprovo a spec", em 2026-12-24. Referência
verificável: ainda não há comentário na Issue #31 registrando esta aprovação; até lá a
única fonte é a sessão.

Proposta de 2026-12-24 (REQ-053, spec nova sem a marcação `SDD review: v1` bloqueia): pedida
por `luvittor` na mesma sessão, depois de a Issue #195 (PR #200) chegar com a spec sem a
marcação e passar isenta. `luvittor` respondeu "Abra o REQ-053"; isso autorizou escrever a
proposta, e não a aprovou. Depois de escrita, `luvittor` aprovou o texto na mesma sessão, na
frase "Aprovo a spec", em 2026-12-24. Referência verificável: ainda não há comentário na Issue
#31 registrando esta aprovação; até lá a única fonte é a sessão.

Proposta de 2026-12-30 (o `--pr` deixa de rodar a cada push): pedida por `luvittor` numa
sessão de trabalho com agente, na frase "eu nao quero que cada push peça um sdd-review, mas
quero que o CI fique vermelho enquanto nao tiver um review de todo o codigo elegivel". O
código já bloqueia o PR quando a rodada `--pr` falta ou está vencida; muda só o gatilho.
`luvittor` pediu a mudança neste PR (resposta "Agora no 168"); isso autorizou escrever a
proposta, e não a aprovou. Depois de escrita, `luvittor` aprovou o texto na mesma sessão, na
frase "Aprovo a spec", em 2026-12-30. Referência verificável: ainda não há comentário na Issue
#31 registrando esta aprovação; até lá a única fonte é a sessão.
