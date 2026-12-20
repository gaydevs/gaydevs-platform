# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/139 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

Seguir o precedente da ficha de candidatura (`ApplicationNotFound`, #113):

- `usePollList` guarda o identificador para o qual a API respondeu `404` (`ApiError` com `status === 404`) e expõe `notFound`, verdadeiro só enquanto o identificador atual é esse. Toda resposta de um novo carregamento (sucesso ou falha que não seja 404) limpa esse estado; sem isso, voltar a uma enquete que passou a existir (ou falhar de outro jeito) manteria o 404 antigo.
- Novo `PollNotFound` (eyebrow `404`, título "enquete não encontrada", link "voltar para as enquetes" para `pollsBase()`), no mesmo formato do `NotFoundPage`.
- `PollsPage` renderiza `PollNotFound` antes do ramo de erro genérico.

## Backend (avaliado, fora desta entrega)

A Issue pede avaliar a troca da mensagem padrão de 404 das rotas de API por uma genérica em português. Fica de fora: mudaria o contrato de todas as rotas (fora do Low Risk) e o frontend já não depende da mensagem para o caso da enquete. Se fizer sentido, vira Issue própria.

## Validação

`PollsPage.test.tsx` com o 404 e com a falha genérica; lint, typecheck e a suíte do frontend.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
