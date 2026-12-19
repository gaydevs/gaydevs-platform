# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/144 · Spec: [spec.md](spec.md)
Fast-track risk: Medium

## Abordagem

Tudo em `backend/`, sem mudar migrations nem código de produção; só seeders, config,
`.env.example`, testes e documentação.

1. **Guarda local única.** Um ponto compartilhado (trait ou método base) que lança
   exceção fora de `local`. Aplicado em `DatabaseSeeder` e em cada seeder filho, para
   que `db:seed --class=...` também seja protegido. Hoje `DevelopmentUserSeeder`
   apenas retorna em silêncio fora de produção; passa a recusar de forma explícita.
   Mantém `DEVELOPMENT_SEED_ENABLED` como chave adicional.
2. **Admin por `.env`.** Novas chaves em `config/development.php` (ex.:
   `DEVELOPMENT_ADMIN_EMAIL`, `DEVELOPMENT_ADMIN_NAME`), documentadas em `.env.example`
   com valores vazios. `updateOrCreate` por e-mail, `member_type = admin`.
3. **Membros de teste.** Estender `DevelopmentUserSeeder` com cenários que faltam
   (admin de teste, membro vindo de candidatura aprovada), mantendo os e-mails `.test`
   já existentes. O membro de candidatura aprovada deve usar `ApplicantLifecycle`
   (ou equivalente) para o vínculo `applicant_id` ficar coerente.
4. **Candidaturas no seed padrão.** `DatabaseSeeder` chama `ApplicantDemoSeeder`
   depois do admin/membros. Hoje ele roda `clear()` e recria; verificar que isso
   preserva admin e membros reais e que a re-execução é idempotente (já há teste).
5. **Pelo próprio sistema.** Em vez de gravar linhas, os seeds usam o sistema:
   - `Support/LocalBrowser` envia requisições pelo kernel HTTP da aplicação (rotas, middleware,
     CSRF, cookies, sessão, rastreio de visitantes e login por OTP; o código sai do e-mail do
     mailer `log`). Cada "navegador" tem cookies e IP próprios (faixa de documentação
     203.0.113.0/24) e o user agent `gdev-dev-seed`, que identifica o tráfego do seed.
   - `Support/Clock` move o relógio para o passado a cada passo, então eventos, votos e sessões
     ficam datados quando "aconteceram". Textos publicados só valem a partir da data de
     publicação, então páginas de candidatura são visitadas no presente.
   - `DevelopmentActivitySeeder`: todo membro e admin ativo entra por OTP; alguns entram de
     outro aparelho ou erram o código; visitas anônimas; preferências; e as tabelas do framework
     por APIs do framework (job e batch na fila `database`, job falho, trava de cache, token
     Sanctum, estado SMTP via `SmtpTransportStateStore`). Reexecutar remove o tráfego anterior do
     seed e refaz.
   - `DevelopmentPollSeeder` + `Support/PollStory`: admins criam, encerram e ocultam; membros
     votam, trocam, retiram, sugerem e removem a própria opção, tudo pelas rotas de enquetes.
     Oito enquetes (4 tipos × aberta/encerrada) mais uma antiga com votos sem membro, escrita
     como os dados antigos. Reexecutar substitui as enquetes dessas perguntas e preserva as demais.
   - `ApplicantDemoSeeder`: 22 candidaturas em todos os estados; decisões (aprovar/rejeitar)
     feitas por `ApplicantLifecycle`, que cria os membros; sessões de candidato por
     `ApplicantSessions`.
   - `DevelopmentUserSeeder`: 19 usuários masculinos e fictícios (admin e member, ativos e
     inativos).
   Desvios conscientes: o login do seed baixa o custo do bcrypt (restaurado depois) para o seed
   caber em cerca de 1 minuto; as candidaturas continuam gravadas por linha nos passos de
   formulário (o fluxo real exige Turnstile e rede) e só as decisões e sessões passam pelos
   serviços.
6. **Textos e versões.** Confirmar como `ApplicationTerms` obtém as versões atuais
   e garantir que os seeds usem essas versões (sem versões hardcoded; hoje há uma
   versão antiga proposital no caso do Tim Cook, que é parte do cenário).
7. **Documentação.** Seção no `backend/README.md` (substituindo a atual de seed) com
   passo a passo: `.env`, variáveis do admin, `migrate:fresh --seed`, login por OTP
   com mailer `log`, re-execução.

## Riscos e pontos a decidir no checkpoint

- Medium, não High: não toca auth em produção nem schema. A guarda de ambiente é a
  única salvaguarda de segurança, e por isso tem teste dedicado.
- `migrate:fresh` apaga o banco: a documentação deve avisar, e o seed não executa
  nada destrutivo por si.
- Se aparecer necessidade de alterar migration, serviço de produção ou contrato de
  API, parar e escalar com `fast-track.mjs 144 escalate`.

## Validação

`php artisan test` (Pest) no backend, com testes novos:
guarda de ambiente, idempotência (duas execuções), coerência de textos/aceites e
presença de dados em todas as abas. Verificação manual de `migrate:fresh --seed`
em banco vazio e login do admin por OTP (log).

## Aprovação

Fast-track Medium aprovado por um gdev antes da implementação. Implementação
pendente do checkpoint Medium Risk.
