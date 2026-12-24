# Candidaturas — operação e gates de release

Issue #113 · Spec 00113 · High Risk. Não autoriza ativação em produção.

## Configuração

Somente no ambiente persistente do backend. Não incluir credenciais, telefone ou destinatário no Git, bundle ou logs.

| Variável | Default / ação |
| --- | --- |
| APP_FRONTEND_URL | URL compartilhada da plataforma; consumida como configurada, desde que não esteja vazia |
| MAIL_FROM_ADDRESS | remetente SMTP e destinatário dos avisos de candidatura; confirmar que a caixa recebe mensagens |
| WHATSAPP_SUPPORT | número internacional sem espaços |
| TURNSTILE_TEST_MODE | true autoriza chaves dummy explicitamente; falso obrigatório em produção |
| TURNSTILE_SITEKEY / SECRET | credenciais do widget; só sitekey pública |
| TURNSTILE_HOSTNAME / ACTION | hostname permitido / application_otp |
| APPLICATION_OTP_COOLDOWN | 60 segundos |
| APPLICATION_OTP_EMAIL_HOUR / IP_HOUR / DAY | 5 / 10 / 50 |
| APPLICATION_VERIFY_IP_HOUR / APPLICATION_OTP_ATTEMPTS | 20 / 5 |
| APPLICATION_MAIL_DAY | 100 (OTP + aviso) |
| APPLICATION_SESSION_IDLE_DAYS / ABSOLUTE_DAYS | 30 / 90 |

OTP: 6 dígitos, 10 minutos conforme passwordless. Cadastro e avisos não consomem a metade final das cotas globais horária e diária; falhas também consomem reserva. Cache compartilhado com locks atômicos, IP confiável, HTTPS e APP_KEY estável. Cookie candidato Secure/HttpOnly/SameSite=Lax independente da sessão de membro; `APPLICATION_COOKIE_SECURE=false` (padrão `true`) remove só o `Secure`, serve apenas ao desenvolvimento por HTTP fora de localhost (o compose do backend o usa) e, em produção, deixa o cadastro indisponível. Disponibilidade é derivada das configurações obrigatórias, sem flag manual. Config pública expõe apenas enabled, sitekey, action, cooldown. Produção exige transporte real e nenhuma versão atual de texto em minuta (`is_draft`) em `terms_document_versions`. As versões e os textos vivem no banco, sem variável de ambiente; versão final só após aprovação humana documentada.

## Turnstile e perfis

CSP: permitir script-src e frame-src de https://challenges.cloudflare.com sem ampliar outras diretivas. Usar [chaves dummy oficiais](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) somente com modo de teste explícito; a disponibilidade continua recusando esse modo em produção. Siteverify continua obrigatório. Validar hostname/action reais em QA isolado, nunca usar chaves dummy em produção.

Perfis: o servidor só valida formato e domínio dos links de LinkedIn, GitHub e Instagram e não consulta nenhuma rede para confirmar que o perfil existe (consulta ao GitHub removida pelo gdev solicitante em 2026-12-03). Conferir manualmente a existência dos perfis antes da decisão de admissão. Turnstile falha fechado.

## Migrations e recuperação

Backup restaurável e upgrade ensaiado com dados sintéticos em MySQL compatível com host e PHP 8.3. Conferir FK, generated column active_email UNIQUE, múltiplos NULL, índices. CI MySQL 8.4 não comprova o host. DDL MySQL não é transacional: interromper release em falha, manter ambiente em manutenção, inspecionar schema/migrations; não repetir ALTER às cegas. Somente migrate --force no release aprovado. Nunca migrate:fresh/db:wipe em dados reais. Downgrade com histórico de candidaturas ou destinatário OTP distinto do e-mail normalizado atual bloqueado; snapshots redundantes de login não impedem rollback. Parar escritas durante reversão. Se rollback parcial falhar, conferir migrate:status antes de retomar; preferir correção progressiva após uso real. Restauração exige coordenação para preservar dados posteriores. Testes MySQL de upgrade/concorrência usam schemas descartáveis separados do banco de testes no GitHub Actions com CI=true, GITHUB_ACTIONS=true, APP_ENV=testing, host 127.0.0.1:3306 e banco testing; o marcador APPLICATION_MYSQL_CI é interno aos subprocessos descartáveis. Nunca usar banco real.

## Scheduler e avisos

applications:notifications é verificado a cada cinco minutos e fica devido a partir das 09:00 (APP_TIMEZONE). A primeira execução após esse horário envia um único e-mail com todas as candidaturas pendentes; se o cron perder 09:00, a próxima execução recupera o aviso. Não há segundo resumo no mesmo dia, mesmo que novas candidaturas entrem após o envio. Recusa por cota não conta como tentativa e a candidatura fica para a próxima execução; sem worker adicional; lock e claim condicional. Conferir schedule:list, cron e cache compartilhado. Uma intenção por candidatura na transação de submissão. Fila administrativa é fonte de verdade.

| Estado | Ação |
| --- | --- |
| pending | processamento automático; verificar cota/available_at |
| sending | aguardar; stale após 15min vira unknown |
| sent | não reenviar |
| failed | revisar configuração/cotas; falha pré-envio |
| unknown | entrega não comprovada; não reenviar automaticamente |

Admin consulta notification_status e fila. Verificar metadados autorizados do provedor. Se não confirmar entrega, atender manualmente pela fila; intervenção exige autorização, registro e backup. Não retornar unknown a pending sem prova de não entrega. Textos da candidatura (política, proposta, regras dos grupos e frases dos checks) ficam em `terms_documents`/`terms_document_versions`. Para mudar um texto: criar uma migration que insere uma versão nova (nunca editar uma publicada), com `published_at` e `is_draft` (false só após aprovação humana, T035); o deploy aplica com `migrate --force`. Documento (política, proposta, regras, proposta progressista) é publicado com `App\Support\TermsPublication::document()`, que publica junto, com a mesma versão e o mesmo momento, uma versão nova de cada frase ligada a ele, com o texto atual; é essa versão nova que faz os aceites anteriores deixarem de valer e a pessoa aceitar de novo. Documento publicado sozinho deixa a candidatura indisponível até as frases o acompanharem. Aceites antigos continuam apontando para a versão da frase e do documento que a pessoa aceitou. Aviso contém somente a quantidade de candidaturas submetidas e o link autenticado para a lista (/applicants), sem dados pessoais; MAIL_MAILER=log apenas em QA isolado.

## Privacidade e gates

Revisar e aprovar texto definitivo e versão, confirmar que a identidade do controlador pessoa física é acessível pelos contatos administrativos do rodapé, validar fornecedores e transferências internacionais, conforme [procedimentos internos de privacidade](privacy-operations.md). Associação ao grupo pode revelar dados sensíveis. Preservar histórico não autoriza retenção irrestrita. Sem purge automático; pedidos excepcionais por processo humano. Revisar logs HTTP/proxy (Referer, query, cookies e bodies), backups, e-mail e permissões. Debug desativado. Não publicar minuta. Não é parecer jurídico. Validar CI, host, CSP, backup, QA HTTPS mobile/desktop, Turnstile e outbox com dados sintéticos. Resolver pendências T029/T032 e obter revisão de outro gdev. Merge e release humanos separados.
