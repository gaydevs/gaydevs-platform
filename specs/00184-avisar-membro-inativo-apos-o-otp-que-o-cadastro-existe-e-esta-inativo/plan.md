# Plano técnico

Issue: https://github.com/gaydevs/gaydevs-platform/issues/184 · Spec: [spec.md](spec.md)
Fast-track risk: Low

## Abordagem

Aplicar a menor alteração necessária para atender a Issue, preservando os contratos existentes.

- Backend: `ApplicationAuthController::verify` responde `{status: 'inactive_member', whatsapp_url}` quando o `User` confirmado não está ativo; ativo segue `{status: 'member', next: 'login'}`. Antes do código, nada muda.
- Frontend: `ApplicationPage` guarda o contato e mostra a tela "seu cadastro está inativo" com o `WhatsAppButton` existente.

## Validação

Executar os testes diretamente relacionados e verificações de integridade do diff.

## Aprovação

Fast-track aprovado por um gdev antes da implementação. Esta aprovação cobre spec, plan e início da implementação enquanto o risco permanecer Low.
