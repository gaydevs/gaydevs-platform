# 00139 — Enquete inexistente mostra a mensagem crua do backend em inglês

Issue: https://github.com/gaydevs/gaydevs-platform/issues/139
Estado: fast-track Low Risk aprovado para implementação.
Fast-track risk: Low

## Objetivo

Ao abrir uma enquete que não existe (link antigo, endereço errado ou enquete removida), a página mostra hoje a mensagem crua do backend em inglês (`No query results for model [App\Models\Poll].`). Deve mostrar uma página no padrão da 404 da plataforma, em português, com caminho de volta para a lista de enquetes.

## Escopo

- Só frontend. Uma resposta `404` ao carregar a enquete da rota (`/polls/<identificador>`) mostra "enquete não encontrada", com eyebrow `404` e link para a lista de enquetes, sem texto do backend.
- Outras falhas ao carregar (ex.: 5xx, rede) continuam mostrando a mensagem de `pollErrorMessage`, como hoje.
- Fora do escopo: mensagem 404 do backend, falhas de ações dentro de uma enquete já carregada (votar, sugerir, ocultar, encerrar, auditoria).

## Critérios de aceite

- Enquete inexistente mostra "enquete não encontrada" com link para a lista, sem texto do backend.
- Outras falhas ao carregar continuam mostrando a mensagem de erro.
- Teste automatizado cobrindo o 404 e a falha genérica.
- Backend avaliado e mantido fora desta entrega (ver plan.md).

## Aprovação

Fast-track aprovado por um gdev antes da implementação.
