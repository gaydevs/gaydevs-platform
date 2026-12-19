# 00144 — Criar uma base de seeds para recriar o ambiente local do zero

Issue: https://github.com/gaydevs/gaydevs-platform/issues/144
Estado: fast-track Medium Risk com checkpoint humano aprovado.
Fast-track risk: Medium

## Objetivo

Recriar um ambiente local completo e reproduzível com um único comando,
`php artisan migrate:fresh --seed` (em `backend/`), sem passos manuais.

## Situação atual (verificada no código)

- `DatabaseSeeder` só chama `DevelopmentUserSeeder` (10 membros de teste), e apenas
  com `DEVELOPMENT_SEED_ENABLED=true`. Não cria admin.
- `ApplicantDemoSeeder` (11 candidaturas) é separado, exige ambiente `local` e usa o
  primeiro admin existente, se houver.
- Não há seed de enquetes, sessões, códigos ou observações de visita.

## Requisitos

- R1. Admin(s) de desenvolvimento definidos por variáveis do `.env` local (e-mail e nome);
  nenhum dado pessoal no repositório. Sem as variáveis, nenhum admin é criado e o seed avisa.
- R2. Membros de teste em cada situação: ativo, inativo, admin e membro originado de
  candidatura aprovada.
- R3. Candidaturas de demonstração em todos os estados e abas, com aceites coerentes
  com as versões atuais dos textos, incluídas no seed padrão.
- R4. Todas as tabelas do banco populadas, de preferência pelo próprio sistema (serviços e
  rotas reais), com datas escalonadas no passado: usuários admin e member (ativos e
  inativos), candidaturas em todos os estados, enquetes de todos os tipos (escolha única ou
  múltipla, opções fixas ou abertas a sugestões), abertas e encerradas, com votos, votos
  trocados e votos retirados; logins por OTP, sessões, visitas, preferências e as tabelas do
  framework (fila, cache, tokens, estado SMTP).
- R4a. Nomes de exemplo de pessoas são masculinos e fictícios.
- R5. Seeds idempotentes e que se recusam a rodar fora do ambiente `local`.
- R6. Documentação do passo a passo para recriar o ambiente local.

## Fora do escopo

Dados de produção (proibido), dados pessoais reais, ambiente Docker (#39) e alterações
de schema ou de migrations.

## Critérios de aceite

- Em banco vazio, `migrate:fresh --seed` termina sem erro; é possível entrar como admin
  pelo OTP (mailer `log`), ver todas as abas de candidaturas com dados e seguir o fluxo
  de candidatura de ponta a ponta.
- Rodar os seeds duas vezes não duplica dados nem quebra o ambiente.
- Teste Pest comprova a recusa fora do ambiente local.
- Teste Pest roda os seeds sobre banco migrado e confere a coerência básica (textos
  sincronizados, aceites nas versões atuais).
- Nenhum e-mail, nome ou telefone real no repositório; dados do admin vêm do `.env`.
- Documentação atualizada.

## Aprovação

Fast-track Medium aprovado por um gdev antes da implementação. Checkpoint humano sobre
spec/plan e risco aprovado pelo gdev em 2026-12-19 (`fast-track.mjs 144 checkpoint`).
Ampliação do R4 e R4a solicitada pelo gdev na mesma sessão depois do checkpoint; segue só
em seeders, testes e documentação, sem mudar o risco. Nova confirmação do gdev pendente.
