# Padrões de fraqueza do `/sdd-review`

Análise de 2026-12-25, feita a pedido de um gdev antes de continuar o desenvolvimento.
Os problemas encontrados nas rodadas e nos PRs que usaram o `/sdd-review` (#168, #192, #199,
#200) não são soltos: eles se repetem em cinco padrões. As correções estão na Issue #204
(proibir PR empilhado), nas tasks T105 a T110, T112 e T113 de `tasks.md` (simplificar as regras,
aqui no #31, depois da #204) e na Issue #206 (experimentar modelos mais baratos). Nenhuma delas muda regra sem passar pelos gates normais.

## 1. "Na dúvida, libera"

Quando o script não consegue ter certeza, ele isenta em vez de bloquear.

- Spec sem `SDD review: v1` era isenta. Foi assim que a #195 (PR #200) passou só com uma rodada
  `--branch`, sem ninguém pedir dispensa. O REQ-053 fechou esse caso para spec nova.
- No local, se `origin/develop` não pode ser lida, a spec nova continua isenta
  (`specNewAtBase` devolve `false`). Esse caminho não tem teste.
- PR sem spec é isento.
- O check `sdd-pr-check` roda o código da `develop`: uma regra nova só vale no CI depois do merge.

Todos os buracos sérios encontrados tarde eram deste tipo.

**Como corrigir:** na dúvida, bloqueia, e um gdev dispensa por escrito. Trocar o REQ-053 e a
isenção do REQ-035 por "spec sem a marcação sempre bloqueia" e revisar os demais
caminhos que isentam (tasks do #31).

## 2. Adivinhar de onde o PR saiu

Para não revisar o que veio de outra branch, o script adivinha a branch de origem pelo histórico
do Git (REQ-049, REQ-050, REQ-052), porque os helpers não registram a origem e todo PR aponta
para a `develop`.

- Na #199, escolheu `feat/00184-...` em vez da branch do #31 (empate entre branches irmãs).
- No #168, em 2026-12-24, escolheu `techdebt/00196-...`, que nasceu do próprio #31, e tirou
  `reviews/090-pr-r3.json` da rodada `--pr`.
- Na #199, o `review-check --stage pr` tratou 90 registros de `specs/00031-*/reviews/` como se
  não fossem registros da spec 00188.

Um chute errado tira arquivos da revisão sem aviso.

**Como corrigir:** proibir o PR empilhado (#204), para a origem ser sempre a `develop`, e depois
reanalisar e remover as regras que só existem pela adivinhação (tasks do #31). A alternativa de gravar
a origem e suportar o empilhamento (#202, PR #203) foi tentada e encerrada: espalhava mudanças
pelo CI, pelo contrato do PR e pela sincronização do Project.

## 3. Acreditar no que a IA diz que fez

O script prova que o arquivo da rodada existe e tem o formato certo. Ele não prova que a revisão
foi boa.

- Tempo, tokens, agente, modelo e `independence` são autodeclarados por quem orquestra.
- Em 2026-12-25, o verifier da rodada `--pr` reexaminou 0 dos 121 achados abertos; na tentativa
  anterior, 8, e só pela presença da citação.
- Revisores registram "não rodei os testes" e a rodada vale igual.
- A rodada da #195 gravou duração 0 e foi aceita.

A qualidade depende do modelo e de quem orquestra, o que pesa mais com modelos mais baratos.

**Como corrigir:** assumir como limite e dizer no resumo o que é autodeclarado; medir cada modelo
novo contra os achados já registrados antes de adotá-lo (#206); de vez em quando, um gdev
confere uma amostra.

## 4. Crescer por remendo

Cada problema novo virou um requisito novo, acrescentado no fim da spec (REQ-049 a REQ-053).

- O item 13 da constitution diz que as demais specs "ficam isentas"; o REQ-053 bloqueia spec
  nova sem a marcação.
- O texto do REQ-035 na spec ainda fala em isenção sem a ressalva do REQ-053.
- A T097 diz que o `pr-create` foi testado, mas não há teste dele sozinho.

Por isso é difícil ver o todo: não existe uma página única com as regras.

**Como corrigir:** uma passada de consolidação, com uma tabela única de regras, a emenda do item
13 da constitution (aprovada por um gdev) e o registro da T097 corrigido (tasks do #31).

## 5. Caro e frágil de rodar

- Uma rodada `--pr` usa 8 agentes e, em 2026-12-24, cerca de 760 mil tokens.
- Um commit entre abrir e gravar a rodada obriga a refazê-la (aconteceu em 2026-12-24).
- 121 achados baixos abertos que ninguém lê viram ruído.
- 95 registros numa spec só.

Quanto mais cara a rodada, maior a tentação de pulá-la, como na #195.

**Como corrigir:** menos revisores onde eles quase não acham nada, revisar só o que mudou e
decidir os achados baixos em lote (tasks do #31).

## O que está firme

- O estado e o bloqueio são calculados por script, com regra fixa e testada.
- O agente nunca grava aprovação, dispensa ou risco aceito em nome de um gdev.
- A sandbox SDD roda os testes com Git real, GitHub simulado e rede bloqueada.
- Os testes de mutação do REQ-053 derrubaram as 4 mutações.
