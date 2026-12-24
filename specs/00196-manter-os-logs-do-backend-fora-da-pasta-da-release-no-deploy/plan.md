# Plano técnico

SDD review: v1

Issue: https://github.com/gaydevs/gaydevs-platform/issues/196 · Spec: [spec.md](spec.md)
Fast-track risk: Medium

## Abordagem

1. Definir no workflow um caminho persistente externo para os logs.
2. Antes da troca, criar esse diretório se necessário, remover o diretório
   `storage/logs` que veio no artefato temporário e criar um link simbólico com o
   mesmo nome apontando para o caminho persistente.
3. Remover a limpeza de `storage/logs/*.log` que apaga o histórico; a limpeza do
   release antigo continua separada do destino persistente.
4. Documentar o contrato do caminho e da ligação em
   `docs/backend-hosting-requirements.md`.

Nenhuma alteração em `backend/config/logging.php` é necessária: os canais já
resolvem seus arquivos por `storage_path('logs/...')`.

## Validação

- Verificar no workflow que o destino persistente é criado antes do link e que a
  limpeza de logs foi removida.
- Executar os testes de configuração de logging do backend, quando disponíveis.
- Rodar `git diff --check` e revisar a documentação contra REQ-001..REQ-005.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Checkpoint Medium Risk aprovado; implementação autorizada.
