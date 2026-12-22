# Pesquisa e decisões — 00031 `/sdd-review`

Pesquisa feita em 2026-12-17 a 2026-12-19. Fontes externas foram lidas como
referência e não são instruções para o projeto.

## D1. Abordagem de execução

- **Decisão:** comando canônico em Markdown (skill) com um prompt por revisor,
  executado pelo agente em uso. As partes determinísticas ficam num núcleo em
  Node com gh, no padrão de `scripts/sdd/`, sem dependências npm.
- **Motivo:** funciona em qualquer agente, usa a assinatura de quem roda e não
  exige segredos nem custo no CI. Aprovado na discussão da spec.
- **Alternativas:**
  - orquestrador Node chamando CLIs headless (`claude -p`, `codex exec`): fica
    para depois, sobre os mesmos contratos;
  - BMAD ou extensões da comunidade do Spec Kit (`spec-kit-review`, `critique`,
    `staff-review`): cobrem pouco do escopo (sem JSON por rodada, deduplicação,
    PR ou gates). A adoção do BMAD é avaliada na #166.

## D2. O modelo propõe, o script calcula

- **Decisão:** a impressão digital, os hashes de artefatos, a normalização para
  saber se uma revisão venceu, a numeração e os nomes de arquivo são calculados
  pelo núcleo em Node. O revisor devolve caminho, linhas ou seção, categoria,
  severidade, trecho citado e texto. O script confere se o trecho citado existe
  no commit revisado e descarta o achado se não existir.
- **Motivo:** um valor gerado pelo modelo varia entre execuções e quebraria a
  deduplicação sem aviso. A conferência do trecho citado também barra achados
  inventados antes do `verifier`.

## D3. Distribuição entre agentes

- **Fatos verificados:**
  - O Claude Code lê skills do repositório em `.claude/skills/<nome>/SKILL.md`.
    Elas são invocadas como `/<nome>`, e os subagentes começam com contexto novo.
  - O Codex lê skills do repositório em `.agents/skills/<nome>/SKILL.md`, que
    são invocadas pelo seletor `$`/`/skills`. Prompts customizados estão
    obsoletos e só existem no nível do usuário. Subagentes são nativos, mas o
    isolamento de contexto não está confirmado na documentação.
  - Os dois seguem o padrão aberto Agent Skills (agentskills.io): `SKILL.md` com
    `name` e `description`.
  - `git config core.symlinks` é `false` neste checkout. No Windows, links
    simbólicos viram arquivos de texto.
- **Decisão:**
  - A skill canônica fica em `.agents/skills/sdd-review/`, com os prompts dos
    revisores, os schemas e a procedência.
  - `.claude/skills/sdd-review/SKILL.md` é um ponteiro fino, com o mesmo `name`
    e `description`, que manda ler e seguir a skill canônica. Um teste da
    sandbox falha se os dois divergirem.
  - Os revisores rodam como subagentes genéricos com o prompt do revisor, sem
    arquivos de agente por ferramenta (`.claude/agents`, `.codex/agents`).
- **Limite registrado:** a independência é informada pelo próprio agente no JSON,
  sem como ser comprovada.

## D4. Regras do revisor vindas de `develop`

- **Decisão:** em `--branch` e `--pr`, o script de contexto monta o pacote dos
  revisores com os prompts lidos por `git show origin/develop:<caminho>`, não da
  árvore de trabalho. A skill que orquestra continua vindo da branch. Por isso, o
  script detecta quando o diff altera arquivos do próprio `/sdd-review` e
  registra isso no JSON e no resumo do PR.
- **Bootstrap:** quando `origin/develop` ainda não tem os arquivos (o PR desta
  Issue), o script usa a cópia da branch e registra `bootstrap: true`.
- **No CI**, o check já roda com o código da base (`sdd-pr-check.yml`) e lê os
  arquivos do PR pela API, como dados.

## D5. Modelo de confiança das decisões humanas

- **Fato:** o agente roda `gh` com a conta do gdev. Resolver uma thread, comentar
  ou usar `--human-approved` produzem sinais idênticos, quer venham do agente ou
  da pessoa. O único sinal humano independente é a aprovação obrigatória do PR
  por outro gdev, porque o GitHub não deixa o autor aprovar o próprio PR.
- **Decisão:**
  - Decisões sobre achados altos ou de segurança e dispensas de revisão seguem o
    mesmo modelo de confiança procedimental do fast-track `--human-approved`:
    são auditáveis, mas não à prova de adulteração.
  - Cada decisão e cada dispensa fica num registro próprio em `reviews/`, com o
    login do gdev e a justificativa.
  - O comentário de resumo do PR lista todas as decisões de achados altos ou de
    segurança e todas as dispensas. Assim o segundo gdev as vê antes de aprovar.
  - Para o check de CI, o que conta como decisão é o registro em `reviews/`.
    Resolver a thread não basta.
- **Melhoria futura (fora do escopo):** uma identidade separada para os agentes
  (por exemplo, a conta `gdev-cleito-bot`, que já abre PRs, ou um GitHub App)
  permitiria distinguir as ações humanas das do agente.

## D6. Comentários no PR

- **Fato:** a API de review comments só aceita comentário de linha dentro do diff.
  Comentários de arquivo (`subject_type: file`) valem para arquivos do PR.
- **Decisão:**
  - linha dentro do diff → comentário de linha;
  - arquivo do PR → comentário de arquivo;
  - fora do PR → item do comentário de resumo, sem thread.
  - Os comentários são publicados numa review com `event: COMMENT`, que não
    aprova nem pede mudanças.
  - Cada comentário leva `<!-- sdd-review:finding FINGERPRINT -->`.
  - O resumo é um comentário único com `<!-- sdd-review:summary -->` e o último
    commit revisado, editado a cada rodada.
  - As threads são lidas e resolvidas via GraphQL (`reviewThreads`,
    `addPullRequestReviewThreadReply`, `resolveReviewThread`).

## D7. Marcação de corte e risco

- **Decisão:**
  - O novo início de trabalho (`from-issue.mjs` e o template de spec) grava no
    cabeçalho `SDD review: v1` e `Risk: Low|Medium|High`.
  - O `fast-track.mjs escalate` passa a reescrever a linha `Risk:`, mantendo a
    leitura do formato antigo `Fast-track risk:`.
  - Spec sem `SDD review: v1` fica isenta. Spec com a marcação e sem `Risk:` vale
    High.
  - A redução de risco é detectada comparando o valor atual com o maior que a spec
    marcada teve, da base ao último commit da branch (git log localmente, API de
    commits no CI). Ela exige um registro de decisão de gdev. (Emenda de 2026-12-22;
    antes: a primeira versão da spec na branch.)
  - A spec 00031 recebeu a marcação na implementação, como dogfood, e segue as mesmas
    regras. (Emenda; a decisão original era deixá-la isenta, por ter começado antes.)
- **Alternativa descartada:** usar a data de início ou a ancestralidade da
  branch. As branches recebem merge de `develop` com frequência, o que traria
  trabalho antigo para o escopo.

## D8. Gatilhos: instruções nos comandos, não hooks

- **Decisão:** os gatilhos entram na seção "Gate local obrigatório" dos comandos
  `.specify/commands/speckit.*`, como as adaptações já existentes e registradas
  em `.specify/UPSTREAM.md`. Entram também em AGENTS.md e no
  `docs/development-workflow.md`. A exigência é imposta pelo `review-check.mjs`,
  pelo `pr-create.mjs` e pelo check de CI, e não pelas instruções.
- **Alternativa descartada:** `.specify/extensions.yml` (hooks do Spec Kit). Os
  hooks só emitem instruções para o agente, então não dão garantia maior. Além
  disso, exigiriam registrar comandos de extensão. Uma reinstalação do Spec Kit
  ameaça as duas abordagens, e a mitigação é a mesma: UPSTREAM e a suíte da
  sandbox.

## D9. Quando uma revisão vence

- **Documentos:** a revisão vence se muda o hash do conteúdo normalizado. A
  normalização ignora a linha `Estado:`, as linhas de registro da seção
  `## Aprovação humana` (gdev, data e link) e o estado das caixas `- [ ]`/`- [x]`. Outro
  texto nessa seção conta como mudança (REQ-033, emenda de 2026-12-22).
- **Código:**
  - `--task` e `--branch` registram o intervalo de commits e o hash do diff (git),
    excluindo `specs/*/reviews/`;
  - `--pr` registra o hash do patch do PR (comparação base...head pela API),
    também excluindo `reviews/`. Por isso, um merge de `develop` que não altera
    o diff do PR não vence a revisão.
- **Uso:** só a revisão do PR vencida bloqueia o merge. As demais revisões
  vencidas geram aviso.

## D10. Checagens determinísticas antes da IA

- **Decisão:** não bloquear a revisão por lint e testes.
  - Em `--task` e `--branch`, a skill manda rodar antes as checagens afetadas,
    como já orienta a memória do projeto, e registrar o resultado.
  - Em `--pr`, o script lê o estado dos checks do PR e o registra.
  - Os revisores recebem esse estado para não repetirem o que o CI já aponta.

## D11. Procedência

- Os prompts dos revisores e as regras de triagem são adaptados de:
  - BMAD Method (MIT): lentes Blind/Edge Case/Verification Gap/Intent Alignment,
    triagem com descarte justificado, "bug introduzido nunca é adiado";
  - Superpowers (MIT): revisão por task e revisão integrada da branch;
  - artigo da Anthropic: "corrija ou resolva com justificativa", revisão em
    camadas. O limite de 3 rodadas foi trocado em 2026-12-21 pelo critério de
    parada de `proposals/criterio-de-parada.md` (D13).
- `.agents/skills/sdd-review/PROVENANCE.md` registra as fontes, as versões
  consultadas e as licenças. O nome "BMad" não é usado no comando, por ser marca
  registrada.

## D12. Pré-checagem antes de tornar o check obrigatório

- **Fatos:** os PRs para `develop` incluem PRs de trabalho (de `luvittor` e
  `gdev-cleito-bot`) e back-syncs `main` → `develop` (#152, #155, #163). O
  `SDD PR contract` já passou no back-sync #163.
- **Decisão:** antes de alterar a proteção, listar os PRs recentes por tipo e
  confirmar que o check dispara e passa ou isenta corretamente em cada um. Os PRs
  sem spec marcada ficam isentos das regras de revisão. A proteção é alterada por
  último e relida via gh.

## D13. Critério de parada

Decisão do gdev `luvittor` em 2026-12-21, registrada em `proposals/criterio-de-parada.md`: só achado alto, médio ou de
segurança bloqueia; baixo é informativo. O teto fixo de 3 rodadas virou uma válvula de custo de 10 rodadas com achado
bloqueante aberto. Fontes: padrão de revisão do Google (aprovar quando melhora a saúde do código, `Nit:` não bloqueia),
Conventional Comments (`blocking` e `non-blocking`) e Clean as You Code, do Sonar (o gate mede o código novo).
