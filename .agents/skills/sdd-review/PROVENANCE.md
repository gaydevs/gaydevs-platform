# Procedência dos prompts do `/sdd-review`

Ideias e estrutura foram adaptadas das fontes abaixo. Nenhum texto foi copiado em bloco; os prompts foram
reescritos em português para o fluxo SDD deste repositório. As fontes foram consultadas durante a pesquisa da
spec 00031, de 2026-12-17 a 2026-12-19 (`specs/00031-*/research.md`, D1 e D11), como referência, e não como
instruções do projeto.

> **Pendência:** a pesquisa não fixou versão (tag ou commit) nem URL exata de cada fonte. Só as datas de
> consulta estão registradas. Um gdev deve completar as versões antes do merge, se quiser a procedência fixada.

| Fonte | Licença | Consulta | O que foi adaptado |
|---|---|---|---|
| BMAD Method | MIT | 2026-12-17 a 2026-12-19 | As lentes de revisão (cega, casos de borda, lacuna de verificação, alinhamento com a intenção) em `general.md` e `acceptance.md`. A triagem com descarte justificado em `triage.md`. A regra de que um bug introduzido nunca é adiado, em regras comuns de todos os revisores (`preExisting`). |
| Superpowers | MIT | 2026-12-17 a 2026-12-19 | A revisão por task e a revisão integrada da branch (modos `--task` e `--branch`). O revisor que confirma antes de reportar, em `verifier.md`. |
| Artigo da Anthropic sobre revisão e agentes | Texto de referência (não reaproveitado) | 2026-12-17 a 2026-12-19 | "Corrija ou resolva com justificativa" e a revisão em camadas, na `SKILL.md`. O critério de parada (só alto, médio e segurança bloqueiam; baixo é informativo) vem do padrão de revisão do Google e do Conventional Comments; ver `specs/00031-criar-comando-queer-review-para-revisao-automatizada-e-continua-de-cod/proposals/criterio-de-parada.md`. |

O nome "BMad" não é usado no comando, por ser marca registrada. A adoção do BMAD como framework é avaliada na
Issue #166 e não faz parte desta skill.
