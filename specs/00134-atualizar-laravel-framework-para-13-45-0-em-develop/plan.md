# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/134 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

`composer update laravel/framework --with laravel/framework:13.45.0 --no-install` resolve a versão sem mexer nas
demais. O Composer local (2.9.5) é mais antigo que o que gerou o lock de `develop` e reescreveria o arquivo todo (tira
`published-time` de cada pacote); por isso só a entrada de `laravel/framework` resolvida é levada ao lock de
`develop`, com a mesma codificação do Composer. O `content-hash` não muda, porque o `composer.json` não muda.

## Validação

- Diff de 7 linhas, só na entrada de `laravel/framework`.
- `composer validate` e `composer audit --locked` locais.
- Suíte do backend no CI (MySQL e SQLite) e "Backend Audit".

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
