# 00165 — Ativar e desativar usuários com registro de alterações

Issue: https://github.com/gaydevs/gaydevs-platform/issues/165
Estado: fast-track Medium Risk com checkpoint humano aprovado.
Fast-track risk: Medium

## Objetivo

Permitir que um admin ative e desative usuários pela plataforma e mantenha um registro
imutável de cada alteração, com base extensível para editar outros dados do usuário
(e-mail, nome, tipo de membro) no futuro sem redesenhar a tela nem o log.

## Escopo

- Área administrativa de membros (`/gaydevs/platform/members`, wordmark `/gdevs/members`; todo gdev admitido é membro, admin é um papel), restrita a admin ativo, com seleção de gdevs em
  **componente compartilhado** (cards alfabéticos com nome e iniciais, esqueletos,
  atualização silenciosa, login obrigatório, "Área restrita" para não admin, mobile e desktop).
  A listagem inclui usuários inativos e indica o status de cada um.
- Ficha do usuário com status atual, ação de ativar/desativar com confirmação e histórico
  de alterações do mais recente para o mais antigo (somente leitura).
- Registro de alterações genérico por campo, gravado na mesma transação da mudança.
- Registro backend de campos editáveis; nesta etapa só `status`.
- Ao desativar, encerrar as sessões do usuário; ele deixa de conseguir entrar.

## Fora do escopo

Editar e-mail, nome ou tipo de membro (só a base extensível); criar ou excluir usuários;
ações em lote; aviso por e-mail ao usuário afetado; tela global de auditoria; histórico
anterior a esta entrega; migrar a tela das Anotações (#115, não integrada) para o
componente compartilhado.

## Requisitos

- **RF1** Somente admin ativo acessa a área e os endpoints; autoria e permissão decididas no servidor.
- **RF2** Listar todos os usuários (ativos e inativos) em ordem alfabética, com status.
- **RF3** Alterar o status exige confirmação na interface; a tela só exibe o novo estado após confirmação do servidor.
- **RF4** Cada mudança efetiva grava um registro por campo alterado (usuário afetado, admin autor,
  campo, valor anterior, valor novo, motivo opcional, data/hora, observação de IP/dispositivo) na mesma
  transação do update; se o log falhar, nada muda.
- **RF5** Mudança sem efeito não gera registro. Repetir a mesma requisição (mesma `event_key`) não duplica.
- **RF6** O log é só de inserção: sem edição ou exclusão pela aplicação; `actor_user_id` vem da sessão.
- **RF7** Admin não desativa a si mesmo nem o último admin ativo.
- **RF8** Alterações concorrentes sobre o mesmo usuário não corrompem estado nem log (`row_version`).
- **RF9** Desativar encerra sessões ativas; reativar não as restaura.
- **RF10** Incluir um campo editável novo é registrar uma definição no backend, sem mudar o formato do log.

## Critérios de aceite

- Admin ativo vê todos os gdevs em ordem alfabética, inclusive inativos, e abre a ficha de qualquer um;
  deslogado vê o login e não admin vê "Área restrita".
- Ativar e desativar persiste, reflete na tela e gera exatamente um registro com os dados de RF4.
- Pedir o status atual, ou repetir a requisição, não altera nada nem duplica registro.
- Falha ao gravar o log reverte a mudança de status.
- Autor forjado no corpo da requisição é rejeitado; registros não são editáveis nem apagáveis pela aplicação.
- A ficha mostra o histórico mais recente primeiro, com autor, data e mudança legível.
- Usuário desativado perde sessões e não autentica; reativado volta a entrar.
- Auto-desativação e desativação do último admin ativo são recusadas com mensagem clara.
- Duas alterações concorrentes: a segunda recebe conflito, sem log órfão.
- Teste com um campo fictício registrado comprova RF10.
- Testes de backend e frontend passam; interface funciona em mobile e desktop.

## Aprovação

Risco Medium classificado e aprovado por um gdev em 19/12/2026 (conversa com o agente) antes de gerar
estes artefatos. Um checkpoint humano adicional sobre spec/plan e risco é obrigatório antes da
implementação: `node scripts/sdd/fast-track.mjs 165 checkpoint --human-approved`.
