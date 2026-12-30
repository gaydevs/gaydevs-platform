# Proposta de decisão: critério de parada do `/sdd-review`

Status: **confirmada pelo gdev `luvittor` em 2026-12-21** (instrução humana explícita na sessão do agente: "confirmo a
proposta como luvittor, implemente"). Proposta escrita pelo agente; implementada na mesma sessão.

Interpretação adotada na implementação (um gdev pode vetar):
- `isBlocking` = alto, médio ou segurança (`blocksAsHuman` continua sendo alto ou segurança). Por isso o agente continua
  podendo recusar, com justificativa, um achado **médio** que não seja de segurança ("corrija ou resolva com justificativa"),
  como já era; só alto e segurança exigem gdev. A regra 6 foi lida assim.
- A válvula de custo ficou em **10** rodadas por etapa desde a última decisão ou dispensa de gdev.
- A verificação das correções segue por rodada independente; a spec (REQ-010 e a regra de rodadas) foi emendada.

## Problema

O `/sdd-review` hoje só termina uma etapa quando não há **nenhum** achado aberto, e um achado só vira `fixed`
quando uma rodada seguinte o verifica. Há um teto de 3 rodadas desde a última decisão de um gdev. No dogfood da
spec 00031 isso gerou um impasse: as correções da rodada 3 não podiam ser verificadas, porque a rodada 4 estava
proibida, e só uma dispensa de gdev destravou. Revisores de IA quase sempre acham algo novo e baixo, então
"zero achados" não é um critério que convirja. Isso contradiz o objetivo do projeto: um ciclo agêntico, sem
interação humana sempre que possível.

## O que é invenção nossa e o que tem fonte

| Mecanismo | Origem |
|---|---|
| Revisores em camadas e isolados, triagem com descarte justificado, verifier | BMAD, Superpowers e artigo da Anthropic (ver `PROVENANCE.md`) |
| Parar de revisar quando o achado só é polimento | Google eng-practices (abaixo) |
| Marcar cada comentário como bloqueante ou não | Conventional Comments (abaixo) |
| Só o código novo conta para o gate | Clean as You Code, do Sonar (abaixo) |
| Teto fixo de 3 rodadas e `fixed` só por rodada seguinte | **Nossa. Não encontrei fonte.** |
| Dispensa de gdev como saída do impasse | **Nossa. Não encontrei fonte.** |

## Evidências consultadas (2026-12-21)

- [The Standard of Code Review, Google](https://google.github.io/eng-practices/review/reviewer/standard.html): o
  revisor deve aprovar quando a mudança melhora a saúde do código, mesmo que não seja perfeita. O que é polimento
  recebe o prefixo `Nit:` e não bloqueia. Um impasse não pode ficar parado.
- [Conventional Comments](https://conventionalcomments.org/): cada comentário traz a decoração `blocking` ou
  `non-blocking`; o não bloqueante não impede a aceitação.
- [Clean as You Code, SonarQube](https://docs.sonarsource.com/sonarqube-server/10.4/user-guide/clean-as-you-code):
  o gate mede o código novo e não recomenda condições sobre o código antigo. A busca não mostrou severidade como
  condição do gate; o Sonar usa tipo e contagem de issues.
- Sobre o ciclo agêntico com humano em dois pontos (a spec e o PR):
  - [Qodo](https://qodo.ai/blog/spec-driven-development-ai-coding-agents) e
    [Vercel](https://vercel.com/i/spec-driven-development): escrever a intenção antes e conferir o PR contra ela, com um
    revisor que não escreveu o código. Ambos são fornecedores com interesse no fluxo.
  - [O'Reilly, Beyond code review](https://www.oreilly.com/radar/beyond-code-review/): a especificação e a
    verificação são onde o julgamento humano mais importa.
  - [Red Hat](https://www.redhat.com/en/blog/when-coding-agents-outpace-code-review-framework-earned-autonomy):
    começar com zero merges autônomos e ampliar a autonomia com a confiança.
  - [Telerik](https://www.telerik.com/blogs/why-coding-agent-governance-needs-more-than-approval-gates): só a aprovação
    humana não basta; reservá-la para onde o julgamento agrega valor e reforçar com permissões, regras, exceções e
    registro.
  - [Microsoft Learn](https://learn.microsoft.com/en-gb/training/modules/design-agent-architecture-integration/5-pull-request-governance-controls):
    rotear as mudanças do agente por PR, com checks e revisões obrigatórios.
  - Estudo empírico de PRs de agentes ([arXiv 2605.22534](https://arxiv.org/pdf/2605.22534)): só 35,7% das rejeições
    foram falhas claras do agente. Evidência mista.

Limites da pesquisa: não achei uma definição padrão do fluxo "humano define a spec e revisa só o PR final", embora o
padrão de dois pontos apareça de forma consistente. Parte das fontes é de fornecedores. A prática de resolver
threads de PR eu cito de conhecimento geral, sem fonte consultada agora.

## Proposta

1. **O que bloqueia.** Só achado `high`, `medium` ou de segurança, e que não seja pré-existente. Achado `low` é
   informativo (equivale a `Nit:` e a `non-blocking`): fica registrado e visível no resumo do PR, mas não bloqueia
   nem reabre o ciclo.
2. **Campo explícito.** Cada achado ganha `blocking: true|false`, derivado da regra 1 e mostrado no resumo do PR.
3. **Só o código novo.** Achado em trecho que a mudança não tocou nunca bloqueia (já é assim com `preExisting`).
4. **Critério de parada da etapa.** A etapa termina quando uma rodada não deixa achado bloqueante aberto. Sem teto
   fixo de 3 rodadas.
5. **Verificação das correções.** Continua sendo feita por uma rodada independente, mas ela deixa de contar contra
   qualquer limite. No `--pr`, isso já acontece a cada push, na revisão incremental.
6. **Impasse.** Se o agente quer recusar um achado bloqueante, ou o mesmo achado reabre, o caso vai para um gdev.
   Só isso exige humano no meio do ciclo. Achado `high` ou de segurança continua só recusável por gdev (a lógica da
   Telerik: reservar o humano para o julgamento).
7. **Válvula de custo.** Um teto alto (sugestão: 10 rodadas por etapa) existe só para limitar gasto se algo divergir.
   É decisão de engenharia, não prática de mercado, e a proposta deixa o número em aberto.
8. **Dispensa de gdev** deixa de ser o caminho normal. Fica para a exceção, não para destravar o ciclo.

## Efeito no ciclo agêntico

Os humanos continuam em dois pontos, como o projeto já define: o gdev delimita e aprova a spec, e outro gdev faz a
aprovação final do PR. No meio, o agente roda `/sdd-review`, corrige, verifica e segue sem pedir ninguém, a menos
que haja impasse (regra 6) ou risco alto. Isso é coerente com os dois pontos de revisão que as fontes descrevem e com
a recomendação de ampliar a autonomia aos poucos (Red Hat). A regra de Risk (Low, Medium, High) e o `pr-check`
continuam como guardrails, no sentido da Telerik e da Microsoft Learn.

## O que mudaria no código, se aprovado

- `review-core`: `maxRounds` e `nextRound` deixam de bloquear em 3 e passam à válvula de custo; `blocksAsHuman` e o
  estado derivado ganham o campo `blocking`.
- `review-check` e `review-remote`: o bloqueio passa a vir de achado bloqueante aberto, não de qualquer achado aberto.
- Resumo do PR (`review-pr`) mostra `blocking` e agrupa os informativos.
- Documentação: `SKILL.md`, `data-model.md`, `contracts/sdd-review-cli.md`, constituição (item 13) e testes.

## Alternativas

- **Só subir o teto de rodadas.** Adia o impasse e mantém o critério "zero achados", que não converge.
- **Manter como está.** Mantém a garantia de que nenhum achado fica sem tratamento, ao custo de um gdev no meio do
  ciclo a cada impasse.

## Riscos

- Achados `low` que nunca bloqueiam podem se acumular. Mitigação: o resumo do PR os lista, e o gdev vê todos na
  aprovação final.
- Severidade é atribuída pelo próprio revisor de IA. Um achado grave mal classificado como `low` não bloquearia.
  Mitigação: o verifier confirma a severidade, e um gdev revisa o PR.
