# Plano técnico — 00095 (escopo reduzido)

Issue: https://github.com/gaydevs/gaydevs-platform/issues/95
Spec: [spec.md](spec.md), revisão de 16/12/2026.
Risco High preservado. Estado: plano revisado, aguardando aprovação humana antes de tasks e implementação. O plano original permanece no histórico Git.

## Decisão arquitetural

GitHub Project Status é a fonte de verdade da etapa SDD. Auto-add e inicialização Backlog continuam nativos; scripts SDD existentes executam as transições autorizadas pelos gdevs. A auditoria observa e informa, nunca corrige, promove ou fecha issues. Não adicionar serviço, banco, orquestrador, agente ou dependência externa para esse fim.

## Implementação mínima

1. Atualizar a branch do PR #126 com origin/develop via merge, preservando alterações publicadas e os workflows do gdev. Resolver conflitos pontualmente: #142 já corrigiu o teste de versão da API; #132 ajustou buffers do CLI. Preservar o comportamento validado das duas correções, sem restaurar código obsoleto. Não reescrever histórico nem fazer push forçado.
2. Manter core.mjs, verificações de Priority, paginação de cards, idempotência, leitura antes/depois da escrita e retries limitados de leitura. Tratar card arquivado/duplicado e divergências observadas como erro; evitar escrita cega ou repetição de mutação incerta. Revalidar status terminal antes de fechar a Issue, inclusive no retry. Não prometer atomicidade: não há CAS para o Status. Para início parcial, orientar a retomada da mesma branch/spec com validação de identidade e comandos existentes; automatizar recuperação apenas se indispensável para preservar o contrato, sem recriar artefatos nem conceder aprovação.
3. Reduzir reconcile.mjs a uma consulta paginada de issues e cards, com Priority lida da fonte nativa. Identificar conflitos por issue, não interromper outras por card duplicado. Produzir JSON com identificadores, códigos de achado, estado observado e recomendação de revisão humana; nenhuma proposta de Status alvo ou ação de escrita. Detectar:
   - issue aberta SDD sem card, card sem Status ou com opção desconhecida, card duplicado ou arquivado com issue aberta;
   - issue aberta SDD sem Priority válida; issue aberta sem tipo (exceto Team Access identificado); ignorar Task e demais tipos não SDD;
   - Done sem fechamento completed, Rejected/Canceled sem fechamento not_planned, issue fechada com Status não terminal;
   - opcionalmente, em escopo limitado, sinais objetivos de regressão nativa e atividade incompatível; nunca deduzir etapa por branch/PR.
   Não confundir pendência normal de release com divergência. Falhas de coleta entram no relatório e resultam em código de saída não zero. Escopo por --issue N (repetível), default read-only e --dry-run compatível; recusar --apply, --advanced e --close-delivered antes de qualquer acesso. Eliminar os módulos de reconstrução histórica de gates/releases e respectivos testes exclusivos de escrita. Aproveitar testes de prevenção e fixtures realmente usados; não manter código morto.
4. Manter sdd-tests.yml. Em sdd-reconcile.yml, preservar cron 24 5 * * * e execução manual na branch padrão, permissões mínimas, sem required check global. Produzir resultado agregado não sensível e distinguir auditoria limpa, com achados e coleta falha. Não disponibilizar detalhes do Project em logs/artefatos públicos; relatório detalhado só via CLI autenticada. Testar acesso com token padrão se viável; se insuficiente, solicitar credencial com leitura do Project, sem conceder escrita. O bot atual não tem escopo workflow: se alterações YAML forem rejeitadas, entregar arquivos exatos ao gdev para publicação autorizada, sem contornar proteção.
5. Atualizar documentação operacional e descrição do PR, substituindo instruções de apply. Preservar cron :24 e horários definidos pelo gdev. Registrar limites e vínculo #125. Confirmar Sync with issue status na interface autenticada, sem alteração até autorização específica se estiver habilitado. Se indisponível, registrar evidência e limite; não inferir a configuração da divergência de valores.

## Validação

- Executar a sandbox obrigatória node scripts/sdd/test.mjs, sem rede real ou credenciais; usar fixtures para card ausente/duplicado/arquivado, status terminal incoerente, Priority ausente, tipo ausente, falha de coleta e flags de escrita recusadas. Confirmar nenhuma mutação para todos os cenários de auditoria.
- Revalidar testes de core/status/from-issue/fast-track/pr-sync/release-sync, incluindo no-op, falha parcial, divergência concorrente observada e leitura posterior. Manter testes #132/#142. Rodar git diff --check e suite completa no GitHub Actions. Verificar relatório agregado sem conteúdo privado.
- Em fixture controlada autorizada, verificar persistência da transição e ausência de regressão após janela de observação; não executar mutações contra issues de produto. Registrar resultado e limitações. Auditoria real somente leitura, comparar com as 60 issues/cards consultadas em 16/12 e reportar casos novos sem corrigir.
- Reavaliar achados CodeRabbit conforme o novo escopo: correções de auditoria/duplicidade e prevenção de fechamento concorrente continuam aplicáveis; regras de escrita histórica excluídas não se aplicam após remoção. Verificar cada comentário antes de resolver. Não aprovar PR pelo agente.
- Validação da agenda/credencial na branch padrão depende de integração e release autorizadas. Não ativar escrita periódica nem declarar execução em produção concluída antes da validação real.

## Aprovações e entrega

A revisão da spec foi apresentada no commit c8a17a9; o gdev solicitou acesso à interface e continuidade em 16/12 (mensagens “acesse vc a interface e tudo mais o que precisar” e “continue”). A autorização cobre avançar com a revisão técnica, não aprovação antecipada de plano ainda não apresentado, PR ou release. Plano aguarda aprovação humana conforme constitution. Nenhum merge em develop/main, deploy ou alteração de configuração remota nesta fase.
