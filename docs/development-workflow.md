# Fluxo de trabalho

Fluxo normal: Issue → spec (o quê) → plan (como) → tasks (execução) → código →
PR para develop → release para main → produção. O risk-based fast-track mantém a
mesma rastreabilidade e ajusta os gates ao risco: Low segue após uma aprovação
inicial, Medium exige um checkpoint humano adicional antes da implementação e High
usa o fluxo normal. Cada gdev escolhe seu agente; IA é opcional e altamente
recomendável. O processo também funciona executando os comandos manualmente.

1. Crie a Issue na interface com o form correto ou peça ao agente. Feature, Bug,
   Refactor e Tech Debt usam uma spec; no fast-track ela é gerada em formato sucinto.
   Team Access, outros forms e Issues sem tipo SDD ficam fora. Risk e Priority são
   conceitos independentes: prioridade não autoriza nem bloqueia fast-track.
2. Consulte `node scripts/sdd/issue.mjs 27`: body, tipo, labels, responsáveis,
   comentários, Priority e relações blocked by / blocking vêm do GitHub atual.
   `node scripts/sdd/from-issue.mjs 27` também permite consultar Issues bloqueadas,
   sem alterar arquivos, branches ou Project. Blockers impedem início, não leitura.
3. Inicie o fluxo normal com `node scripts/sdd/from-issue.mjs 27 --start`. Para
   fast-track já classificado e aprovado por um gdev, use Low Risk com
   `node scripts/sdd/from-issue.mjs 27 --start --fast-track --risk low --human-approved`
   ou Medium Risk trocando `low` por `medium`. `--trivial` permanece como alias legado
   de Low Risk. High Risk não aceita fast-track. O checkout deve estar limpo. O helper
   verifica blockers, parte de `origin/develop` sem upstream, atualiza Project e
   comenta a Issue; no normal cria o rascunho da spec, e no fast-track cria
   `spec.md`, `plan.md` e `tasks.md` sucintos. Não publica a branch.
4. `#27` vira `00027`. Branches: `feat/00027-slug`, `fix/00027-slug`,
   `refactor/00027-slug`, `techdebt/00027-slug`. Uma pasta `specs/00027-slug/`
   atende frontend e backend. Ao retomar, entre na branch existente e releia a
   Issue via `issue.mjs`. Os helpers usam o ID da branch deste worktree para
   localizar exatamente uma pasta `specs/NNNNN-*`; ausência ou ambiguidade é erro.
5. No fluxo normal, sintetize a spec; o rascunho não é uma spec pronta. Um gdev
   aprova spec antes do plan e plan antes das tasks/implementação. No Low Risk, a
   aprovação inicial cobre esses gates e a Issue entra em In Progress. No Medium,
   os três artefatos sucintos são gerados, mas a Issue permanece em Specifying até
   um gdev aprovar `node scripts/sdd/fast-track.mjs 27 checkpoint --human-approved`;
   só então ela entra em In Progress. High Risk segue o fluxo normal. Arquitetura
   relevante, autenticação/autorização sensível, segurança/privacidade, migrations
   destrutivas, contratos de alto impacto ou escopo incerto são High Risk por padrão.
   Se o risco aumentar, pare a implementação e use `fast-track.mjs 27 escalate
   medium|high`; a mesma branch/spec é preservada. Medium passa a exigir checkpoint;
   High exige expandir os artefatos e retomar os gates normais. Tasks ficam em
   `tasks.md`, sem Issues automáticas.
6. A branch criada por `from-issue --start` ainda não possui upstream. Faça a
   primeira publicação explicitamente e só depois crie o PR para `develop`:

   ```sh
   git push -u origin HEAD
   node scripts/sdd/pr-create.mjs --title "Resumo do trabalho" --body "Resumo, testes e riscos relevantes."
   ```

   O primeiro comando cria a branch remota de mesmo nome e passa a rastreá-la.
   Não use `git push` sem destino para tentar publicar uma branch SDD inédita.
   O título do PR é opcional (por padrão usa o da Issue), assim como o texto adicional.
   O comando resolve `Refs #ID` e `Spec: NNNNN` pela branch/Issue/spec e falha
   diante de conteúdo conflitante; não faz push. PR manual continua permitido,
   desde que informe as mesmas referências. Não use `Closes`, `Fixes` ou
   `Resolves` para a Issue SDD nesse PR. O check `SDD PR contract` valida o
   contrato, mas a revisão de outro gdev continua sendo o gate humano antes do
   merge. Depois dela, com os checks obrigatórios verdes, um agente ou um gdev faz o
   merge em `develop`. Use **Create a merge commit**.
7. Depois do PR aberto, mergeado ou fechado, um agente/gdev executa
   `node scripts/sdd/pr-sync.mjs PR_NUMERO` para sincronizar o Project.
   Merge em `develop` deixa a Issue aberta em `Ready for Release`.

## Dependências entre trabalhos

Não empilhe uma branch de trabalho sobre outra ainda aberta. O `sdd-pr-check` e o
`pr-create.mjs` recusam um PR ou uma branch que traz a pasta `specs/NNNNN-*` de outra
spec que ainda não está na `develop`. Quando a Issue filha depende da mãe:

1. Marque a dependência nativa "blocked by" (`node scripts/sdd/dependency.mjs add FILHA MAE`).
2. Comece a filha a partir da `develop`; escreva e aprove spec e plan antes. Como o
   `from-issue.mjs --start` recusa Issue com blocker aberto, a branch `prefixo/NNNNN-slug`
   e a spec são criadas manualmente enquanto a mãe não entra. Coloque o card em
   Specifying com `node scripts/sdd/status.mjs FILHA Specifying`.
3. Comece o código depois do merge da mãe, trazendo a `develop` para a branch com
   merge commit. Esse merge não libera os helpers: a Issue-mãe só fecha no release
   `develop` → `main`, e até lá `from-issue.mjs --start`, o status In Progress e o
   checkpoint Medium continuam recusando a filha.
   No fluxo Medium, a implementação espera o checkpoint aprovado, portanto espera o
   release. Depois que a mãe fechar, faça a transição aprovada por um gdev:
   `node scripts/sdd/fast-track.mjs FILHA checkpoint --human-approved` no Medium, ou
   `node scripts/sdd/status.mjs FILHA "In Progress" --human-approved` nos demais.
4. Se a filha precisa só de um pedaço pequeno da mãe, esse pedaço vira um PR próprio,
   que entra primeiro.

Specs que já estão na `develop` e merges da `develop` na branch não contam como
empilhamento.

O contexto local vem da branch Git; Issue, comentários, Priority e dependências
devem ser relidos do GitHub. Não há ponteiro global nem cache de Issue. Resíduos
antigos de `.specify/feature.json` e `.specify/context/` são ignorados e nunca
consultados ou atualizados.

Se a pasta indicada pelo gdev reúne vários worktrees, cada trabalho novo começa em
um worktree novo, criado da `origin/develop` recém-baixada
(`git fetch origin develop && git worktree add --detach CAMINHO origin/develop`; a
branch da Issue nasce dentro dele com `from-issue.mjs --start`). Se a pasta indicada
é um único worktree, o agente pergunta antes se pode continuar nele, atualizá-lo e
criar ou trocar de branch: trocar a branch de um checkout muda o HEAD para todos os
processos nele. Antes de criar, use `git worktree list` e procure a branch/spec da
Issue para retomar o trabalho existente.

Após merge ou abandono, confira o worktree com `git -C CAMINHO status --short`.
Preserve, faça commit ou descarte conscientemente qualquer alteração necessária;
somente então use `git worktree remove CAMINHO`. A limpeza é uma ação explícita
do gdev e nunca deve remover automaticamente um checkout com trabalho pendente.

Para automação/CI, `SPECIFY_FEATURE_DIRECTORY` aceita uma pasta existente, absoluta
ou relativa à raiz do projeto, somente no ambiente da execução. Nunca use `setx`,
perfil de shell ou configuração persistente. Exemplo em um processo PowerShell
filho, após aprovação da spec:

```powershell
pwsh -NoProfile -Command '$env:SPECIFY_FEATURE_DIRECTORY = "specs/00027-slug"; & ./.specify/scripts/powershell/setup-plan.ps1 -Json'
```

O processo seguinte volta a resolver pela própria branch. `SPECIFY_FEATURE` não
é suportado e causa erro explícito, mesmo com override de diretório. Em detached
HEAD ou sem Git, o override de diretório é obrigatório. Os helpers não concedem
aprovação humana; preservam os gates de spec e plan.

O board é [gaydevs project](https://github.com/orgs/gaydevs/projects/1), privado
da organização. Membros têm Read, `gdevs-team` Write e owners Admin. Fluxo normal:
Backlog → Specifying → Ready → In Progress → Review → Ready for Release → Done.
Encerramentos alternativos: Backlog/Specifying → Rejected; Ready/In Progress/
Review/Ready for Release → Canceled.
Confira no [registro da implantação](sdd-implementation.md) quais recursos estão
ativos. Na rotina, agente/scripts devem atualizar o board via gh; arrastar cards
é uma exceção. A automação integral de cards por eventos privilegiados foi
descartada por complexidade desproporcional; o modelo adotado é automação
assistida por agente/gdev executando scripts versionados.

O auto-add nativo inclui Issues dos tipos Feature, Bug, Refactor e Tech Debt
do `gaydevs-platform`, com Status inicial Backlog. Outros tipos, Team Access
(sem tipo no form atual), Issues sem tipo e PRs ficam fora. A inclusão é
assíncrona; confira o card antes de presumir sincronização. Para uma Issue nova
elegível que ainda não entrou, use `node scripts/sdd/status.mjs NUMERO Backlog`.
Esse fallback via gh exige também o marcador do form. Não use Backlog para
reiniciar o Status de trabalho já em andamento. O auto-add não remove cards
existentes quando o tipo muda; revise esses casos explicitamente.

Priority é o campo nativo da organização, compartilhado pela Issue e pelo
Project, com High, Medium e Low. Não crie uma segunda prioridade no board.

```sh
node scripts/sdd/priority.mjs 27 Medium
node scripts/sdd/dependency.mjs add 27 12    # 27 blocked by 12
node scripts/sdd/dependency.mjs remove 27 12
node scripts/sdd/status.mjs 27 Ready --human-approved
node scripts/sdd/status.mjs 27 "In Progress" --human-approved
node scripts/sdd/status.mjs 27 Rejected
node scripts/sdd/status.mjs 27 Canceled
```

`--human-approved` declara aprovação recebida; não a concede nem a verifica em
um sistema de identidade. Blockers abertos impedem início/Ready/In Progress.
O agente não deve usar a opção sem evidência humana. Em `from-issue`, fast-track
exige `--risk low|medium` e essa flag, registra o Risk na spec/Issue e gera
spec/plan/tasks sucintos. Low pode seguir até PR sem outros gates intermediários;
Medium exige exatamente um checkpoint humano antes da implementação. Review e merge
continuam humanos. `fast-track.mjs ISSUE escalate medium|high` aumenta a governança
sem criar outra branch/spec; High encerra o fast-track e retoma o SDD normal.

Nesta rodada, `status.mjs` opera Backlog, Specifying, Ready, In Progress,
Rejected e Canceled. Rejected registra uma demanda analisada e decidida como
não sendo feita; Canceled registra uma demanda anteriormente aceita/iniciada e
depois interrompida. Ambos atualizam o Project e encerram a Issue como
**Not planned**. Review, Ready for Release e Done continuam reservados às
transições dirigidas por `pr-sync.mjs` e `release-sync.mjs`; `status.mjs` não
libera essas transições como comandos manuais arbitrários. Nenhuma movimentação
de card equivale a aprovação humana.

Comandos finais de PR/release:

```sh
node scripts/sdd/pr-check.mjs 123      # valida contrato SDD do PR
node scripts/sdd/pr-create.mjs --title "Resumo" --body "Contexto adicional" # cria PR da branch atual
node scripts/sdd/pr-sync.mjs 123       # PR de trabalho -> Review/In Progress/Ready for Release
node scripts/sdd/release-sync.mjs 456  # release develop -> main -> Done + completed
```

`pr-sync.mjs` consulta o PR real, valida `Refs`/`Spec` e só aplica:
In Progress → Review, Review → In Progress em close sem merge, ou
Review → Ready for Release em merge para `develop`. Estados terminais
Rejected/Canceled/Done são no-op.

`release-sync.mjs` opera PR `develop → main` já fechado. Se o PR foi fechado sem
merge, não altera nada. Se foi mergeado, descobre as Issues pelo conjunto de
commits do release e pelos PRs de trabalho mergeados em `develop` cujo
`merge_commit_sha` persistido pelo GitHub está nesse intervalo. O corpo do PR
de release pode ficar vazio; o comando não usa título, branch parecida,
mensagem livre de commit ou data como heurística. Ele deduplica por Issue,
finaliza apenas Issues em `Ready for Release` sem trabalho pendente (ver "Novo PR
da mesma Issue"), move para Done e fecha como
completed. Antes de finalizar as Issues, sincroniza o `merge_commit_sha` exato da release de volta em `develop` pela API de merge do GitHub; isso preserva commits novos já existentes em `develop` e evita divergência puramente de histórico entre `main` e `develop`. Deploy não é pré-requisito para Done nesta fase, e falha posterior
de deploy não reabre Issue automaticamente.

### Novo PR da mesma Issue

Enquanto a Issue está em Ready for Release, ela pode receber outro PR. Só dela o
fluxo volta, e apenas para In Progress; Done, Rejected e Canceled não voltam.

1. Na branch da Issue, traga a develop com merge commit:
   `git fetch origin develop` e `git merge origin/develop`. Se a branch foi apagada,
   recrie com o mesmo nome: `git fetch origin develop` e
   `git switch -c <mesmo-nome> origin/develop`. O histórico dela já está na develop.
2. Faça as mudanças e o commit. As tasks novas entram no `tasks.md` da mesma spec, e
   o registro de revisões, quando houver, continua a numeração.
3. O novo PR mantém o Risk da Issue. Se mudar requisito da spec, passe antes pelos
   gates de spec e plan.
4. `node scripts/sdd/status.mjs 27 "In Progress" --human-approved`. O comando exige
   mudanças que a develop não tem (merge da develop e conteúdo já entregue não
   contam) e registra o pedido de retomada em um comentário na Issue. A verificação usa `git merge-tree` (Git 2.38 ou mais novo).
5. Publique a branch, rode `pr-create.mjs` e `pr-sync.mjs` no PR novo.

O `release-sync.mjs` mantém aberta, e lista na saída, a Issue com PR aberto com
`Refs #N`, com PR mergeado na develop depois do release ou retomada ainda sem PR.
O `pr-sync.mjs` de um PR já fechado não muda o Status enquanto houver outro PR aberto
da Issue. Uma retomada abandonada fica em In Progress; só Canceled a encerra.

## Revisão em camadas (`/sdd-review`)

Specs com `SDD review: v1` e `Risk:` no cabeçalho passam por revisores isolados,
com verificação e registro versionado em `specs/NNNNN-*/reviews/`. O normal nasce
com `Risk: High` até o gdev classificar; no fast-track o `Risk:` acompanha o
`Fast-track risk:`, inclusive na escalada. High exige revisão de spec, plan, tasks,
branch e PR, com a revisão por task como aviso; Medium, a mesma matriz; Low,
apenas branch e PR.

- **Gatilhos:** `--spec`, `--plan` e `--tasks` ao fim de cada artefato, `--task ID`,
  `--branch` antes do PR e `--pr` antes de pedir a aprovação de outro gdev e depois de
  corrigir achados. Não precisa rodar a cada push: uma rodada cobre todos os commits desde a
  anterior, e o `sdd-pr-check` fica vermelho enquanto a última rodada não cobre o head do PR.
- **Modelo de confiança:** a IA propõe achados; os scripts calculam impressões
  digitais, conferem as citações, aplicam o critério de parada (só alto, médio e segurança bloqueiam) e gravam os registros. Em
  `--branch` e `--pr`, os prompts dos revisores vêm de `origin/develop`, para que a
  mudança em revisão não afrouxe a própria revisão. Exceção de bootstrap: se o
  prompt ainda não existe em `develop`, a rodada usa o da branch e se marca
  `bootstrap` (no registro e no resumo do PR). Em `--spec`, `--plan`, `--tasks`,
  `--task` e `--staged`, os prompts vêm sempre da árvore de trabalho, sem essa
  proteção. Comentários do PR só valem como marcador se forem de
  OWNER, MEMBER ou COLLABORATOR.
- **Decisões:** o agente recusa achados baixos e médios; achados altos ou de
  segurança, risco aceito, redução de risco e dispensa são sempre de um gdev.
- **Checks:** `node scripts/sdd/review-check.mjs --stage pr` localmente;
  `pr-create.mjs` recusa o PR sem as revisões e o `sdd-pr-check` lê spec e
  `reviews/` do head pela API e confere que a publicação da última rodada de `--pr`
  terminou (o resumo dela está no PR) e que nenhum achado bloqueante existe só num
  resumo, sem registro. Por isso, rode o `review-pr.mjs` antes de
  enviar o commit do registro. Specs sem a marcação que a `develop` já tem e PRs sem spec ficam isentos; spec nova sem a marcação bloqueia, e só a dispensa de um gdev a libera.
- Um gdev pode dispensar todas as revisões do PR de uma vez (bypass), com motivo:
  `node scripts/sdd/review-decide.mjs --waive all --reason "MOTIVO" --gdev LOGIN --human-approved`,
  seguido de commit e push do registro. O check passa e mostra o que foi dispensado.
  Vale até o merge do PR, inclusive para código novo; testes, lint e a aprovação de
  outro gdev continuam obrigatórios. O agente só registra quando um gdev pede.
- No novo PR da mesma Issue (ver "Novo PR da mesma Issue"), as rodadas `--branch` e
  `--pr` revisam o que a branch traz de novo em relação à develop, e o registro continua
  a numeração da spec. As rodadas e o bypass do PR anterior já estão na develop e não
  cobrem o novo PR.
- A revisão não aprova, não faz merge e não substitui a revisão de outro gdev.

Com Project indisponível, `--without-project` permite iniciar com aviso explícito
de sincronização pendente. Não equivale a card criado. Depois sincronize via
`status.mjs`; para um rascunho use `Specifying`.

### Gate agregado de CI

Os checks de audit, lint e testes de backend/frontend são orquestrados por
`.github/workflows/ci.yml`. Em cada `push`, o workflow `CI` chama os workflows
reutilizáveis e publica o job final **`CI Required`**. Esse job usa `needs` para
aguardar todos os checks obrigatórios e falha se qualquer resultado for diferente
de `success`, incluindo `failure`, `cancelled` ou `skipped`.

Na proteção de branch, habilite **Require status checks to pass before merging**
e selecione exclusivamente o status check **`CI Required`**. Os checks
internos continuam visíveis para diagnóstico, mas não precisam ser cadastrados
individualmente. CodeRabbit e `SDD PR contract` não fazem parte desse agregado,
pois não são checks universais de `push`; se algum deles passar a ser gate de merge,
deve ser configurado separadamente.

Fluxo Git: `feat/fix/refactor/techdebt → develop → main → produção`.
As proteções clássicas de `develop` e `main` exigem PR, uma aprovação atualizada
e resolução das conversas, inclusive para admins. Novos diffs invalidam aprovações;
force push e exclusão estão bloqueados. O GitHub impede aprovação pelo autor.
Em `develop`, outro gdev com Write pode aprovar; não é exigida aprovação de admin.

`main` representa produção. Sua restrição de atualização reserva o merge aos
admins; a lista explícita contém o team `gdevs-admins`, com acesso Admin ao repo.
`gdevs-team` mantém Write. A proteção também exige code owner: um membro de
`gdevs-admins` deve aprovar. Essa exigência só identifica o team quando o arquivo
`.github/CODEOWNERS` estiver na própria `main`. Consulte o registro da implantação
para saber se esse bootstrap já foi integrado. Outros gdevs podem deixar reviews;
depois do bootstrap, suas aprovações não substituem a aprovação do code owner.

A promoção normalmente parte de `develop`; a proteção clássica não restringe
a branch de origem do PR. O admin deve conferir origem, diff e aprovação antes
do merge. Enquanto houver um único membro em `gdevs-admins`, outro gdev precisa
abrir o PR de promoção para que esse membro possa aprová-lo. No primeiro PR que
instalar CODEOWNERS em `main`, a aprovação administrativa ainda precisa ser conferida
manualmente. Não usar bypass ou autoaprovação para completar o bootstrap.
Gerencie a composição administrativa pelo team `gdevs-admins`; mudanças de
membros não exigem editar CODEOWNERS ou as listas de restrição de `main`.
O team deve permanecer Visible e com Admin no repo. Admins externos ao team
mantêm acesso nativo de atualização, mas não substituem o code owner exigido.

Para preservar o histórico do checkpoint, de PRs de trabalho e da promoção, usar
**Create a merge commit**. O repositório está configurado com Allow merge commits
habilitado e squash/rebase desabilitados. Qualquer outro repositório que adote
esta infraestrutura SDD reutilizável deve reproduzir essa configuração, salvo se
substituir explicitamente a estratégia de rastreabilidade de releases por outra
equivalente. Aprovação e merge continuam humanos; nenhuma automação aprova,
revisa ou mergeia PRs. Rejected e Canceled são os encerramentos Not planned.
O deploy existente roda em pushes de main/master que alterem frontend ou o
workflow de deploy, além de disparo manual; nem todo merge dispara deploy.
