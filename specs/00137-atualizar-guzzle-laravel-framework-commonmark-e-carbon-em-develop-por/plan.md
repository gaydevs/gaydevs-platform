# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/137 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

`composer update "guzzlehttp/guzzle:^8.6.4" guzzlehttp/psr7 guzzlehttp/promises laravel/framework league/commonmark
nesbot/carbon --no-install` resolve as versões corrigidas e só seis pacotes mudam. Sem a restrição temporária
`^8.6.4`, o Composer escolhia `8.3.x-dev` para o guzzle; com `--with-dependencies`, atualizava 36 pacotes.

O Composer local (2.9.5) é mais antigo que o que gerou o lock de `develop` e reescreveria o arquivo todo (tira
`published-time` de cada pacote). Por isso só as seis entradas resolvidas vão para o lock de `develop`, com a mesma
codificação do Composer, como na 00134. O `content-hash` não muda, porque o `composer.json` não muda.

## Validação

- Diff só nas seis entradas.
- `composer validate`, `composer audit --locked --no-dev` e suíte do backend locais.
- Suíte do backend no CI (MySQL e SQLite) e "Backend Audit".

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
