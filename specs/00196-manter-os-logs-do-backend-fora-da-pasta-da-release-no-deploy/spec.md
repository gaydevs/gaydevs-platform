# 00196 — Manter os logs do backend fora da pasta da release no deploy

SDD review: v1

Issue: https://github.com/gaydevs/gaydevs-platform/issues/196
Estado: fast-track Medium Risk com checkpoint humano aprovado.
Fast-track risk: Medium

## Objetivo

Manter os logs do backend fora da pasta da release no deploy.

## Escopo

Alterar o deploy do backend e a documentação de hospedagem para que os logs
Laravel sejam gravados em um diretório persistente fora de
`/home/dh_jirb5e/vettoretti.dev/gaydevs/api`. O conteúdo dos logs e o endpoint de
monitoramento ficam fora desta mudança.

## Requisitos

- **REQ-001 — Persistência:** o workflow de deploy não pode remover os arquivos
  de log existentes no diretório persistente durante a troca de release.
- **REQ-002 — Caminho ativo:** após a troca, `storage/logs` da release ativa deve
  apontar para o diretório persistente externo usado pelos canais Laravel.
- **REQ-003 — Primeira instalação:** se o diretório persistente ainda não existir,
  o deploy deve criá-lo e concluir a preparação do caminho ativo.
- **REQ-004 — Compatibilidade:** os canais Laravel continuam usando
  `storage_path('logs/...')`, mantendo a rotação diária configurada e sem mudar o
  conteúdo ou o endpoint dos logs.
- **REQ-005 — Documentação:**
  `docs/backend-hosting-requirements.md` deve descrever o diretório persistente,
  a ligação com `storage/logs` e o cuidado para não apagá-lo no deploy.

## Critérios de aceite

- **AC-001:** a etapa de deploy não executa limpeza dos logs no diretório
  persistente e uma release posterior continua encontrando os logs anteriores.
- **AC-002:** uma release nova grava `laravel.log`, `scheduler-*.log`,
  `operational-*.log` e `applications-*.log` no diretório persistente por meio de
  `storage/logs`.
- **AC-003:** em uma instalação sem o diretório persistente, o deploy cria o
  diretório e configura o link antes de executar os comandos finais da release.
- **AC-004:** a documentação publicada informa o caminho configurado e proíbe
  remover o destino persistente durante a troca de release.
- **AC-005:** os testes/verificações relevantes passam e o risco continua
  `Medium`, ou é escalado antes de qualquer implementação adicional.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Um checkpoint humano adicional é obrigatório antes da implementação.
