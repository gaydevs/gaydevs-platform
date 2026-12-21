# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/178 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

Os logins do seed passam pelo kernel da aplicação dentro do processo do `db:seed`.
`LocalBrowser` troca, só enquanto o seed roda, o `RateLimiter` do container por um com
cache em memória, e restaura o original ao terminar (também em caso de erro). O
servidor web é outro processo e continua usando o cache configurado.

A limpeza do seed também solta códigos manuais marcados como substituídos por um código do
seed (`superseded_by_id`); sem isso, o boot seguinte falhava na chave estrangeira.

Como o orçamento global de e-mail é um desses limiters, o seed também usa o mailer
`array` enquanto roda: nenhum envio sai sem ser contado (revisão do CodeRabbit).

Descartado: limpar as chaves do limiter antes do seed (zeraria cotas reais) e
pular o seed quando já houver dados (mudaria o contrato da #144).

## Validação

Teste Pest com cotas esgotadas, `composer test`, `node scripts/sdd/test.mjs` e
reinícios repetidos num stack Docker próprio.

## Aprovação

A aprovação Low Risk da [spec](spec.md) cobre o plano e o início da implementação.
