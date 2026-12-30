# 00207 — Permitir um novo PR da mesma Issue depois do merge em develop

Issue: https://github.com/gaydevs/gaydevs-platform/issues/207
Estado: fast-track Medium Risk com checkpoint humano aprovado.
Fast-track risk: Medium

## Objetivo

Permitir que uma Issue em Ready for Release receba um novo PR, sem ajuste manual de
Status e sem que o release a feche antes da hora.

## Escopo

- De Ready for Release, `status.mjs` só aceita In Progress, e só quando a branch da
  Issue traz mudanças que a `develop` não tem.
- O `release-sync` mantém aberta a Issue com trabalho ainda não entregue.
- Documentação da retomada, inclusive como recriar a branch apagada.

Fora do escopo: PR empilhado, voltar de Done/Rejected/Canceled, e as rodadas do
`/sdd-review` do novo PR (task do #31).

## Critérios de aceite

1. Em Ready for Release com mudanças novas, a Issue volta a In Progress e, com o novo
   PR, o `pr-sync` a leva a Review e depois a Ready for Release.
2. Sem mudanças novas (inclusive só com merge da `develop`), a Issue não volta.
3. Partindo de Ready for Release, nenhum outro destino é aceito; Done, Rejected e
   Canceled não voltam ao fluxo.
4. A branch apagada é recriada pelo caminho documentado; spec e registro continuam.
5. O `release-sync` não fecha a Issue com PR aberto com `Refs #N`.
6. Os casos acima têm teste na sandbox SDD.

## Além do texto da Issue (aprovado no checkpoint)

- **Release com retomada ainda sem PR:** hoje uma Issue em In Progress dentro do release
  faz o `release-sync` falhar inteiro. Manter a Issue retomada aberta, avisar e
  finalizar as demais.
- **PR novo já mergeado, mas depois do release:** a Issue está em Ready for Release, sem PR
  aberto, e seria fechada sem a mudança estar em `main`. Mantê-la aberta.
- **`pr-sync` do PR antigo:** rodado durante o Review do novo PR, levaria a Issue a Ready
  for Release. Não mudar o Status enquanto houver outro PR aberto da Issue.
- **Limite conhecido:** uma retomada abandonada fica em In Progress; só Canceled a encerra.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Um checkpoint humano adicional é obrigatório antes da implementação.
