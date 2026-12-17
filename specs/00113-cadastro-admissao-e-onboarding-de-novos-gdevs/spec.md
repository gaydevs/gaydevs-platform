# 00113 — 🌈 Cadastro, admissão e onboarding de novos gdevs

Issue: https://github.com/gaydevs/gaydevs-platform/issues/113
Estado: aprovada — 2026-11-27 (gdev solicitante).
Fluxo: SDD normal (High Risk por autenticação, autorização, segurança e dados sensíveis).

## Problema e objetivo

Oferecer uma porta de entrada pública para a comunidade GayDevs, com candidatura progressiva, curadoria humana e orientação pós-admissão. Reduzir trabalho operacional sem conceder acesso de membro antes da aprovação.

## Escopo e comportamento

### Jornada 1 — candidatura (visitante e candidato)

1. A landing page oferece o CTA `quero ser um gdev`, distinto do login de membros. Apresenta brevemente a comunidade no WhatsApp, plataforma e Instagram, com convite para ler a landing page, sem duplicar toda a apresentação.
2. O visitante informa o e-mail. Após validação antispam, é criada ou recuperada a candidatura apropriada e enviado OTP. Antes de confirmar o e-mail não é permitido preencher outros dados, consultar candidatura existente ou obter o telefone do scrum master.
3. Após OTP válido, o candidato pode acessar somente a própria candidatura. O contato do scrum master fica disponível em todas as etapas seguintes, inclusive tela final. O número é configurável no ambiente e não integra conteúdo público do frontend.
4. O wizard é mobile-first, com progresso não linear (avanço inicial mais rápido), navegação por etapas e salvamento persistente. Retomar por novo OTP restaura a etapa e os dados já registrados.
5. Dados obrigatórios: nome, sobrenome, data de nascimento (etapa própria; ajuste D1 de 2026-12-06), WhatsApp e LinkedIn, além do e-mail validado. GitHub e Instagram são opcionais. Se GitHub estiver vazio ao avançar, explicar sua importância e pedir confirmação para continuar sem ele. Registrar interesse em colaborar, sem acionar nenhuma automação de colaboração: desde 2026-11-28, em etapa própria "quer colaborar?" com duas áreas opcionais (organização da comunidade; desenvolvimento da plataforma), em que nenhuma marcada significa sem interesse. Perguntar obrigatoriamente como conheceu o GayDevs, em campo de texto livre com autocomplete: App de relacionamento (Tinder, Scruff, Grindr etc.), Rede social (Instagram, Facebook, TikTok etc.), Amigos, Trabalho, Evento de tecnologia e Pesquisa na internet. A busca deve corresponder a qualquer parte das sugestões, inclusive palavras nos exemplos, ignorando caixa e acentos. Permitir resposta personalizada sem exigir seleção; não incluir opções “Outro gdev” ou “Outro”.
6. Validar formato e domínio dos perfis LinkedIn, GitHub e Instagram e bloquear links sintaticamente inválidos. Não consultar nenhuma rede para confirmar que o perfil existe: a existência dos três perfis é conferida manualmente pelo administrador antes da decisão de admissão. Ajuste aprovado pelo gdev solicitante em 2026-12-03 (C1), que removeu a consulta automática ao GitHub prevista em 2026-11-27.
7. Incentivar seguir Instagram e GitHub do GayDevs e do luvittor, sem verificação automática de seguidores.
8. Exibir termos e confirmações diretas. Registrar individualmente as versões e timestamps dos aceites exigidos:
   - Ser gay (aceite próprio) e trabalhar ou estudar com desenvolvimento de software (aceite próprio); conhecer a proposta de uma comunidade engajada e coesa, não necessariamente grande (aceite da entrada).
   - Ajuste de 2026-11-28: o aceite separado sobre o caráter progressista, de esquerda, inclusivo e seguro deixou de ser exigido; a etapa final tem quatro checks simples: "sou gay", "estudo ou trabalho com desenvolvimento de software", "entendi a proposta progressista e de esquerda da comunidade" (acrescentado em 2026-12-01) e "entendi as regras dos grupos SFW e NSFW" (este registra os aceites SFW e NSFW). Ajuste de 2026-11-30 (aprovado pelo gdev solicitante em 2026-11-30, na revisão item a item dos textos): no terceiro, o trecho "regras dos grupos SFW e NSFW" abre um modal só com as regras; o registro guarda se foi aberto e o percentual máximo lido; abrir não é obrigatório; as regras deixam a página de privacidade.
   - Ler e aceitar termos básicos e regras do grupo principal SFW, primeiro grupo de ingresso.
   - Respeitar a restrição de conteúdo adulto e flerte ao único grupo NSFW, `/gdevs/off-topic-nsfw`, no contexto dos grupos.
   - Autorizar especificamente o tratamento de dados pessoais e sensíveis para análise e administração da candidatura/comunidade. A consulta aos perfis externos informados é coberta por essa autorização e pela política de privacidade, sem aceite separado (ajuste de 2026-11-28).
   - Disponibilizar aviso breve e link à política pública antes da coleta do e-mail; exigir autorização específica de dados pessoais/sensíveis antes de solicitar OTP e registrar aceite vigente após prova de controle do e-mail. A consulta de perfis não exige aceite próprio. Na etapa final, agrupar os sete aceites persistidos em cinco checks curtos, com links ao conteúdo completo. Política pública em diálogo `#privacy`, aberto sobre qualquer página, com link no rodapé, controlador pessoa física identificável pelos canais de contato da administração, sem publicação do nome civil. Retenção proporcional sem exclusão automática e atendimento manual aos titulares. Não acrescentar captura automática de perfis nesta feature.
9. Ao submeter, validar todos os dados e aceites; registrar a submissão e notificar o admin por e-mail com acesso à análise. A tela final informa que deve aguardar avaliação e convida a chamar o scrum master no WhatsApp.
10. Em nova autenticação: candidatura incompleta retoma do ponto salvo; pendente exibe a mesma tela final sem reenviar notificação; recusada permite iniciar nova candidatura preservando o registro anterior; e-mail de membro existente é direcionado ao login, sem nova candidatura. Mensagens pré-OTP não devem revelar associação de terceiros à comunidade.

### Jornada 2 — admissão (administrador)

- Área administrativa exclusiva para admins ativos, com fila de candidaturas pendentes por data de submissão ascendente (não data de início).
- Consultar dados (incluindo como conheceu o GayDevs) e aceites, abrir perfis externos e WhatsApp, registrar observações internas, aprovar ou recusar. Não há edição administrativa dos dados cadastrais.
- Registrar responsável e data da decisão. Aprovar cria usuário ativo vinculado à candidatura em operação atômica; recusar mantém histórico sem criar usuário. A decisão só é aplicável a candidatura pendente.
- Inclusão nos grupos WhatsApp continua manual. A liberação da plataforma ocorre na aprovação, sem depender de confirmação de inclusão no WhatsApp.

### Jornada 3 — onboarding (novo membro)

> Removida em 2026-12-14 a pedido do gdev solicitante, que não quer mais essa feature: a plataforma não tem página de onboarding, redirecionamento no primeiro login nem item de menu. Os itens abaixo ficam como registro do que foi aprovado em 2026-11-27. A inclusão nos grupos continua manual.

- Após admissão, apresentar instruções para ingresso no grupo principal SFW e apresentação: como conheceu a comunidade, stack, experiência, desafios atuais, LinkedIn, Instagram e GitHub.
- Explicar os demais espaços e iniciativas conforme a landing page vigente: off-topic-nsfw (único NSFW, opcional), talks de internacionalização de carreira, summit e demais iniciativas publicadas.
- O interesse em colaboração já registrado fica disponível ao admin; o encaminhamento do formulário de ingresso no gdevs-team continua manual.

### Ciclo de vida e dados

- `applicants`: unverified (e-mail submetido), draft (e-mail confirmado), pending (submetido), approved ou rejected (decisão), abandoned (unverified substituída por novo envio do mesmo e-mail), rate_limited (unverified cujo pedido de código foi recusado por limite de tentativas).
- Uma candidatura em andamento por e-mail normalizado; múltiplos registros históricos são permitidos após recusa ou abandono antes da confirmação do e-mail. Nova candidatura tem identidade própria, sem sobrescrever dados ou decisões anteriores.
- Registrar a resposta livre de origem da candidatura em `applicants.referral_source`, sem enum, para consulta administrativa e análise futura.
- Cada OTP de candidatura é associado ao applicant desde a solicitação; distinguir finalidade login/candidatura e registrar destinatário. A relação com user é opcional para OTP de candidatura.
- Usuário criado no novo fluxo referencia o applicant aprovado de forma única; membros existentes permanecem compatíveis sem vínculo. Não criar referências circulares.
- Registrar estado, etapas concluídas, timestamps de transições, submissão, aceites e análise, suficientes para futura avaliação de funil. Não implementar métricas ou dashboard.
- Preservar histórico, inclusive recusas. Não implementar expiração ou exclusão automática de registros nesta feature. A preservação de evidências de abuso, fraude e homofobia deverá observar a LGPD; não equivale a autorização irrestrita para retenção ou acesso.

### Segurança e falhas

- Turnstile validado no servidor antes da criação de registro ou envio inicial/reenvio de OTP de candidatura; limitação por e-mail, IP e global; limites de reenvio e de verificação. Cotas lógicas separadas de login e candidatura, respeitando a capacidade total do transporte.
- OTP expirado, incorreto, usado ou de finalidade diferente não autoriza operação; sessão de candidato não confere privilégios de membro ou admin e não acessa candidatura alheia. A sessão expira independentemente da retenção do registro.
- Validar URLs externas sem permitir acesso a destinos arbitrários, privados ou redirecionamentos inseguros (SSRF). Não registrar segredos, códigos ou dados sensíveis desnecessários em logs/notificações.
- Submissões e decisões repetidas ou concorrentes não duplicam registros, usuários ou eventos de notificação. Falhas de envio, salvamento ou aprovação devem ser tratadas sem conceder acesso indevido; permitir recuperação do fluxo.
- Manter funcionamento do login de membros existentes e das rotas privadas.

### Fora do escopo

Dashboard/indicadores de funil; exclusão automática de candidaturas; edição administrativa de dados; integração automática com WhatsApp ou gdevs-team; verificação automática de seguidores; publicação de dados de candidatos.

## Requisitos verificáveis

- REQ-001: CTA público e apresentação breve com link para a landing page.
- REQ-002: OTP inicial, controles antispam e candidatura persistida antes da confirmação; nenhum acesso privilegiado antes da validação.
- REQ-003: Wizard responsivo, progresso não linear, persistência de etapas e retomada autenticada.
- REQ-004: Campos obrigatórios/opcionais, confirmação explícita da ausência de GitHub, interesse de colaboração registrado e origem obrigatória em texto livre com autocomplete. Data de nascimento obrigatória em etapa própria; menor de 18 fica parado nessa etapa, com orientação de contato pelo WhatsApp e candidatura marcada para o admin (D1, 2026-12-06).
- REQ-005: Validação segura de formato/domínio nas três redes, sem consulta automática a nenhuma delas, e conferência manual de existência dos perfis pelo administrador (C1, 2026-12-03).
- REQ-006: Contato do scrum master fornecido exclusivamente após verificação e links de redes sociais.
- REQ-007: Termos e autorizações individuais (desde 2026-11-28, três checks simples na etapa final; desde 2026-11-30, o das regras dos grupos abre o texto e registra a leitura, além dos aceites de proposta e privacidade na entrada), política pública no rodapé, consentimento específico antes de solicitar OTP (a consulta de perfis não tem aceite próprio desde 2026-11-28); versões e datas persistidas.
- REQ-008: Submissão idempotente, estado pending, notificação administrativa e tela final com WhatsApp.
- REQ-009: Fila administrativa por submissão, consulta (incluindo origem da candidatura), observações e decisões exclusivas de admin.
- REQ-010: Aprovação atômica com vínculo único applicant/user, recusa sem usuário e histórico preservado.
- REQ-011: Retomada conforme estado, nova candidatura após recusa e impedimento de candidatura de membros existentes.
- REQ-012: ~~Onboarding pós-aprovação~~ e operações externas manuais. O onboarding foi removido em 2026-12-14 a pedido do gdev solicitante; resta a parte das operações externas, que continuam manuais.
- REQ-013: Dados de etapas e histórico consultáveis para futura análise, sem painel nem exclusão automática.
- REQ-014: Separação de finalidades e sessões OTP, proteção de dados, rate limits, controle de concorrência e regressão do login existente.

## Critérios de aceite

- Dado um visitante, quando acessa o CTA, então vê a proposta breve e pode iniciar candidatura por e-mail.
- Dado um visitante na tela inicial, o campo de e-mail aparece após marcar que conhece a proposta e autorizar o tratamento dos dados. As duas marcações ficam fixas na entrada, e a seta dentro do campo avança para a validação antispam. Os links abrem modais sem marcar as caixas. Ao enviar o e-mail, antes da confirmação do OTP, cada aceite registra a versão do documento, a data, se seu modal foi aberto pelo link e o percentual máximo do texto que a pessoa alcançou ao rolar nesta etapa. Reiniciar o processo com o mesmo e-mail sem confirmar o OTP cria uma nova candidatura com novos aceites e marca a anterior como abandonada, preservando seus registros. Depois que o e-mail é confirmado, um novo envio sem o código não altera a candidatura: aceites e leitura passam a valer na confirmação do código (aprovado pelo gdev solicitante em 2026-11-30, na revisão item a item dos textos). Um erro no envio do e-mail aparece abaixo do campo. Verificação de segurança, envio do código e digitação do código são telas separadas, em sequência. O código usa as mesmas seis caixas do login de membros e é confirmado ao completar os dígitos, sem botão de confirmar nem de reenviar; um erro mantém a tela atual e oferece "voltar" para recomeçar pelo e-mail.
- Dado Turnstile inválido ou cota excedida, quando solicita OTP, então não é criado novo applicant nem enviado e-mail.
- Dado e-mail novo e controles válidos, quando solicita OTP, então existe applicant unverified vinculado ao OTP; quando confirma, passa a draft e o contato do scrum master fica disponível.
- Dado OTP inválido, expirado, reutilizado ou de outra finalidade, quando tenta acessar a candidatura ou área de membro, então não obtém autorização.
- Dado candidato draft, quando salva etapas e retorna mediante novo OTP, então dados, etapa e progresso são recuperados.
- Dado candidato sem GitHub, quando tenta avançar, então confirma explicitamente a ausência antes de prosseguir.
- Dado candidato preenchendo a origem, quando digita qualquer palavra das sugestões (ex.: Grindr ou instagram), então vê correspondências sem distinção de caixa ou acentos; pode selecionar uma sugestão ou salvar texto próprio, que fica disponível ao admin. Campo vazio impede submissão.
- Dado candidato na etapa de data de nascimento, quando informa data inválida, futura ou de idade implausível, então recebe orientação para corrigir; quando a idade é menor que 18 anos, então confirma a data e a idade calculada antes de gravar; após confirmar, a data é gravada, não avança, é orientado a falar com a administração pelo link do WhatsApp, não pode alterar a data depois e a candidatura aparece marcada como "menor de 18" para o admin; ao completar 18, retoma por novo código e continua do ponto salvo. Sem data válida de maior de 18, a submissão é recusada (D1).
- Dado link sintaticamente inválido, quando informa o link, então recebe orientação para corrigir. A existência dos perfis LinkedIn, GitHub e Instagram não é consultada pelo sistema; é conferida pelo administrador.
- Dado dado obrigatório ou aceite ausente, quando tenta submeter, então permanece draft e nenhuma notificação é disparada.
- Dada candidatura completa, quando submete, então fica pending, registra aceites/submissão e notifica admin; a tela final orienta contato via WhatsApp. Submissões duplicadas não criam outra candidatura nem outra notificação.
- Dada candidatura pending, quando retorna por OTP, então vê a mesma tela final; não altera dados submetidos.
- Dado candidato ou membro comum, quando tenta acessar a fila ou candidatura de terceiro, então o acesso é negado.
- Dado admin ativo, quando acessa a fila, então vê pendentes por ordem de submissão, consulta dados/links, adiciona observações e decide, sem editar dados cadastrais.
- Dada candidatura pending, quando admin aprova, então é criado exatamente um user ativo com applicant_id e o estado muda para approved; falha parcial não deixa aprovação incompleta. O novo membro pode entrar pelo login existente.
- Dada candidatura pending, quando admin recusa, então fica rejected com responsável/data, sem user; novo cadastro pelo mesmo e-mail verificado cria outra candidatura, preservando histórico.
- Dado e-mail já existente em users, quando tenta candidatar-se, então não é criado applicant novo e, após prova de controle do e-mail, é orientado ao login.
- Dado membro aprovado, quando entra na plataforma, então não há inclusão automática em WhatsApp ou gdevs-team. (A página de onboarding com orientações de ingresso foi removida em 2026-12-14 a pedido do gdev solicitante.)
- Dado membro preexistente, quando usa login OTP e funcionalidades atuais, então o comportamento continua compatível.
- Dadas transições de candidatura, quando consultados seus registros, então etapas, datas, aceites e decisões estão presentes, sem dashboard nem exclusão automática.

## Dependências e questões abertas

- Nenhum blocked by/blocking registrado na consulta GitHub da issue em 2026-11-27.
- Dependências operacionais: transporte de e-mail existente e configuração Turnstile; telefone do scrum master no ambiente. Em 2026-12-03 o gdev Luciano Vettoretti confirmou que a caixa de `MAIL_FROM_ADDRESS`, destinatária do aviso diário, está funcional; o cron `schedule:run` é provisionado e conferido pelos workflows `backend-provision-scheduler.yml` e `backend-deploy.yml`.
- Decisões para o plan: pesos exatos da barra e etapas, configuração dos limites e validade de OTP/sessões, persistência de aceites/eventos, validação externa e tratamento de falhas de notificação.
- Questões a validar no gate de spec: texto final e finalidades do aviso de privacidade/consentimentos; forma de disponibilizar o onboarding ao membro aprovado (primeiro acesso e/ou revisita). Não presumir aprovação legal da retenção por prazo indeterminado.
- A política de retenção e resposta a pedidos de titulares exige avaliação própria; exclusão automática está fora do escopo, sem afastar obrigações legais.

## Ajuste aprovado de privacidade (T029)

Em 2026-11-27, o gdev solicitante aprovou na conversa ChatGPT: política pública no rodapé; cinco checks resumidos e links para textos integrais; contato pela administração sem publicar nome civil (identidade do controlador acessível pelo atendimento); retenção justificada sem exclusão automática; procedimentos internos LGPD. Em seguida autorizou a execução com “prossiga”. Não equivale a parecer jurídico ou aprovação de release.

## Aprovação humana

Aprovada integralmente pelo gdev solicitante (2026-11-27, conversa ChatGPT da issue #113, revisão em três blocos): REQ-001 a REQ-014 aprovados, incluindo complemento de REQ-004 (origem em texto livre com autocomplete). A aprovação autoriza elaborar o plan, não implementar. Textos finais de privacidade e forma de apresentação do onboarding continuam sujeitos à revisão do plan.

## Ajustes aprovados em 2026-12-01

Mudanças feitas durante o QA, depois da aprovação de 2026-11-27, aprovadas item a item pelo gdev solicitante Luciano Vettoretti em 2026-12-01, em levantamento com decisão registrada para cada item. A numeração A1–A9 e B1–B6 abaixo identifica esses itens.

- A1. `POST /applications/start` grava a candidatura e os aceites de entrada antes do Turnstile e da prova do e-mail, para registrar também tentativas sem sucesso (spam). Sem exclusão automática desses registros: risco aceito em 2026-12-02 (ver "Riscos aceitos").
- A2. Estados `abandoned` e `rate_limited`, descritos em "Ciclo de vida e dados".
- A3. A etapa final tem quatro checks (o novo é "entendi a proposta progressista e de esquerda da comunidade", chave `values`, versão `2026-12-01`). O trecho "proposta progressista e de esquerda" abre um modal com texto próprio (documento `progressive`), como as regras SFW/NSFW: abrir não é obrigatório e o registro guarda se foi aberto e o percentual lido. A proposta da comunidade ganhou um parágrafo dizendo que o gaydevs é progressista e de esquerda (nova versão `2026-12-01`). Os aceites antigos de valores e de consulta a perfis seguem fora. Candidaturas em andamento confirmam a etapa final de novo. Textos aprovados pelo gdev solicitante em 2026-12-01 (parágrafo da proposta, texto do modal com "dentro e fora da comunidade" e modal opcional).
- A4. Etapas próprias para WhatsApp e colaboração; colaboração com duas áreas opcionais e um texto livre (`collaboration_other`), sem automação.
- A5. WhatsApp validado com `libphonenumber-js` (navegador) e `giggsey/libphonenumber-for-php` (servidor), em formato E.164.
- A6. A sessão do candidato não é apagada: `applicant_sessions` guarda o histórico, com `ended_at` e `end_reason`.
- A7. Eventos e sessões da candidatura ficam ligados aos dados técnicos de acesso (`applicant_events.visitor_observation_id`, `visitor_observations.applicant_session_id`), como informa a política de privacidade. Revisão geral na T029.
- A8. Confirmar o código de candidato encerra a sessão de membro no mesmo navegador, sem aviso prévio (decisão de manter).
- A9. Sessões de candidato recusadas gravam motivo, rota e identificadores internos (sem e-mail, IP ou token) em `storage/logs/applications-*.log`, com retenção `LOG_APPLICATIONS_DAYS`.
- B1. O aviso ao admin é um resumo diário às 09:00 com a quantidade e o link da lista, sem dado pessoal.
- B2. A área de admin fica em `/applicants` e a API em `/applications`.
- B3. A fila tem abas pendentes, em andamento, aprovadas, recusadas e outros (e-mails não confirmados, só leitura).
- B4. A ficha mostra registro em linha do tempo, texto e leitura dos aceites e painel de decisão; aprovar e recusar pedem confirmação e salvam observações alteradas; edições simultâneas de observações dão conflito.
- B5. Lista carregada de 10 em 10 e atualização a cada 15 segundos com a aba visível.
- B6. `ApplicantDemoSeeder` (somente `local`) cria candidaturas de demonstração com nomes de pessoas assumidamente gays e contatos inventados.

## Ajustes aprovados em 2026-12-03

- C1. Removida a consulta automática de existência do perfil no GitHub (`ApplicationProfileVerifier` e `ApplicationProfileProbe`), aprovada pelo gdev solicitante Luciano Vettoretti em 2026-12-03. Na prática ela quase nunca barrava um perfil: só o 410 era `invalid`, o 404 (inclusive de conta oculta) ficava `inconclusive`, o resultado não era gravado nem mostrado ao admin e a busca do DNS dependia do caminho do PHP no host. Fica só a validação de formato e domínio dos três links; a administração confere a existência dos perfis à mão, antes da decisão. Saem também o limite por IP da etapa de perfis (`links-ip`) e o campo `profile_checks` da resposta. A política de privacidade (versão `2026-11-30`, ainda não implantada) foi editada na própria migration dos textos, sem a frase "a validação do GitHub consulta o identificador informado" e sem "validar links".

## Ajuste aprovado em 2026-12-06

Pedido do gdev solicitante Luciano Vettoretti em 2026-12-06: pedir a data de nascimento ao candidato, com as finalidades de confirmar maioridade (a comunidade tem um grupo NSFW), apoiar a curadoria, estatística da comunidade e aniversários no grupo. D1 aprovado pelo mesmo gdev em 2026-12-06, em conversa com o agente durante o QA da PR #121 ("aprovado, segue pro plan"). A aprovação autoriza ajustar o plan, não implementar.

- D1. Etapa própria do wizard, só com a data de nascimento, logo depois da identificação. Campo obrigatório `applicants.birth_date` (data), incluído na migration de applicants desta branch, que ainda não foi para produção.
  - Validação no navegador e no servidor: data válida, não futura e idade plausível (até 120 anos).
  - Menor de 18 anos: a data é gravada, mas a candidatura não prossegue. A etapa mostra que é preciso falar diretamente com a administração pelo link do WhatsApp do scrum master. A candidatura fica em `draft`, parada nessa etapa, com os dados informados até ali, e não pode ser submetida enquanto a pessoa for menor de 18. Ao completar 18 anos, a pessoa retoma pelo e-mail e código de sempre e continua do ponto em que parou; a idade é recalculada a cada acesso, sem ação da administração. Os aceites seguem a regra atual de versões vigentes na submissão.
  - Antes de gravar uma data de menor de 18, o navegador calcula a idade e pede confirmação num modal ("Você nasceu em DD/MM/AAAA, então tem N anos. Está certo?", com "corrigir data" e "confirmar"). Maiores de 18 avançam sem confirmação. O servidor recalcula a idade e decide o bloqueio, independentemente do navegador.
  - Depois de gravada uma data de menor de 18, o candidato não pode alterá-la, nem ao retomar por novo código; isso evita contornar o bloqueio trocando a data. Um erro de digitação é corrigido pela administração no atendimento manual aos titulares (direito de correção).
  - A candidatura de menor de 18 aparece marcada como "menor de 18" na lista (aba em andamento) e na ficha do admin. A marca é calculada pela data de nascimento, sem coluna própria.
  - A ficha do admin mostra idade, data de nascimento e signo (calculados, sem gravar).
  - Menor de 12 anos: a ficha avisa que o dado é de criança e que, pela LGPD (art. 14), não pode ser mantido sem consentimento de um dos pais; orienta a administração a conversar e anonimizar a candidatura (que está em `draft`, portanto sem recusa possível) pelo atendimento manual aos titulares (apagar nome, e-mail, WhatsApp, perfis, origem, texto de colaboração e data de nascimento, mantendo estado, datas e eventos). A anonimização é manual nesta feature, sem botão próprio.
  - Regras dos grupos não mudam: menores de 18 não entram nos grupos.
  - A política de privacidade passa a citar a data de nascimento e as finalidades: confirmar a maioridade, apoiar a análise da candidatura e estatísticas agregadas da comunidade. Como a versão `2026-11-30` ainda não foi implantada, o texto é editado na própria migration dos textos, como no C1. Entra também na revisão da T029. Frase aprovada pelo gdev solicitante Luciano Vettoretti em 2026-12-07: "A data de nascimento serve para confirmar a maioridade, apoiar a análise da candidatura e compor estatísticas agregadas da comunidade; a candidatura de quem tem menos de 18 anos fica parada até a maioridade, com orientação para falar com a administração."
  - `ApplicantDemoSeeder` gera datas de nascimento coerentes: maiores de 18 nas candidaturas submetidas e uma candidatura em andamento de menor de 18, parada na etapa da data, para demonstrar a marca.
- Fora desta feature (Issue própria): painel de estatísticas por faixa etária e aniversários no grupo. Os aniversários expõem um dado pessoal a outros membros e exigem aceite opcional e separado, com nova versão da política.

## Ajuste aprovado em 2026-12-07

Pedido do gdev solicitante Luciano Vettoretti em 2026-12-07, durante o QA da PR #121: uma aba própria para as candidaturas paradas por idade, em vez de deixá-las em "em andamento". Nome e corte de idade (18 anos) definidos pelo mesmo gdev na conversa ("18, pode chamar de \"menores de 18\""). D2 aprovado pelo mesmo gdev em 2026-12-07, na mesma conversa ("aprovado os dois, segue pro plan"). A aprovação autoriza o plan, não a implementação.

- D2. A fila ganha a aba "menores de 18", entre "em andamento" e "aprovadas". Substitui a parte do D1 que deixava essas candidaturas na aba em andamento.
  - A aba reúne as candidaturas em `draft` cuja data de nascimento gravada indica menos de 18 anos hoje. Elas deixam de aparecer em "em andamento", e a contagem de "em andamento" também deixa de incluí-las.
  - A aba segue a regra que já vale para as demais: só aparece quando há pelo menos uma candidatura nela (ou quando está aberta), com a contagem. Se a última candidatura sair dela (aniversário de 18 ou anonimização), ao abrir a lista ela vai para a primeira aba com candidaturas; com a aba já aberta, a atualização automática a mantém e mostra "Nenhuma candidatura parada por idade agora.", como as demais abas fazem.
  - O critério é calculado pela data, como a marca do D1, sem estado nem coluna novos. Ao completar 18 anos, a candidatura volta sozinha para "em andamento".
  - A ficha não muda: continua com a marca "menor de 18", a data, a idade, o signo e os avisos de menor de 18 e de 12.
  - Fora dessa aba não há candidaturas de menor de 18, porque a submissão exige 18 anos e os estados sem e-mail confirmado não chegam à etapa da data.

## Ajuste aprovado em 2026-12-08

- E1. A política de privacidade (versão `2026-11-30`, ainda não implantada, editada na migration dos textos como no C1 e no D1) passa a citar os backups, no fim da seção "Retenção e segurança": "Mantemos cópias de segurança do banco de dados na hospedagem e em armazenamento local da administração, com acesso restrito e criptografia; dados eliminados ou anonimizados a pedido não são restaurados a partir dessas cópias." Frase aprovada pelo gdev solicitante Luciano Vettoretti em 2026-12-08, na revisão da T029 ("aprovo com cripto"). O backup local criptografado é providência do mesmo gdev antes do release; o procedimento está em `docs/privacy-operations.md`.
- Na mesma revisão, o gdev decidiu manter genérica a menção aos fornecedores na seção "Acesso e compartilhamento" ("Hospedagem, e-mail e proteção antispam… podem envolver tratamento fora do Brasil"), sem nomeá-los, para que a troca de fornecedor não exija nova versão da política. Os fornecedores atuais ficam registrados só no levantamento interno da T029.

## Riscos aceitos

### Candidaturas não confirmadas ficam sem exclusão automática (2026-12-02)

Decisão do gdev solicitante Luciano Vettoretti em 2026-12-02: manter os registros `unverified`, `abandoned` e `rate_limited` sem prazo de exclusão automática, como a política de privacidade já informa ("Candidaturas não são excluídas automaticamente"). O gdev não considera isso um risco real; fica registrado como risco aceito. A exclusão ou anonimização continua possível sob pedido do titular, caso a caso, e a T029 só reavalia a decisão se o volume ou o uso mudar.

Os registros guardam e-mail, aceites e dados técnicos de acesso. As respostas do formulário só existem depois da confirmação do e-mail. Esses registros existem para o admin enxergar e estudar tentativas de spam, por isso formas de spam conhecidas e as barreiras de cada uma:

- **Chamadas diretas a `/start` sem passar pelo Turnstile:** criam registros `unverified`. Barreira: 20 pedidos por hora por IP (`APPLICATION_START_IP_HOUR`), contador próprio. Um bot com muitos IPs contorna o limite por IP.
- **Pedido de código com o e-mail de outra pessoa (envio indesejado a terceiros):** exige o Turnstile. Barreiras: 1 código a cada 60 segundos e 5 por hora por e-mail, 10 por hora por IP (`APPLICATION_OTP_IP_HOUR`, contador próprio, separado do de `/start`), 50 por dia no total, e cotas de envio (100 por dia, no máximo metade do limite global).
- **Esgotar os limites para bloquear candidatas legítimas:** pedir códigos até estourar o limite do e-mail de outra pessoa leva a candidatura não confirmada dela a `rate_limited`; em rede compartilhada, o limite por IP é gasto por poucas pessoas; e a cota global de e-mail é compartilhada com o login. Impacto baixo, porque um novo envio cria outra candidatura; aceito em 2026-12-02 (a pessoa mal-intencionada não acessa dados nem confirma o e-mail, e o estado `rate_limited` serve para o admin ver a tentativa).
- **Tentar adivinhar o código recebido:** 5 tentativas por código e 20 verificações por hora por IP.
- **Recomeços repetidos pela mesma pessoa:** cada recomeço deixa uma candidatura `abandoned`, e a anterior fica preservada.
- **E-mail digitado errado ou de propósito de terceiros:** fica `unverified`, sem que o titular saiba; a aba "outros" os mostra aos admins.

### Canal de atendimento aos titulares só por redes que exigem conta (2026-12-08)

Decisão do gdev solicitante Luciano Vettoretti em 2026-12-08, na revisão da T029: manter por enquanto o rodapé só com Instagram e GitHub da administração. A política de privacidade aponta esses contatos para a identificação do controlador e o atendimento aos titulares, mas os dois exigem conta na rede, e o guia interno pede um canal sem login. Fica como risco aceito; o formulário de contato e a nova versão da política são a Issue #136.

### Enquadramento como agente de pequeno porte, sem encarregado (2026-12-08)

Decisão do gdev solicitante Luciano Vettoretti em 2026-12-08, na revisão da T029: tratar o GayDevs, por enquanto, como agente de pequeno porte, sem encarregado nomeado, com o canal de contato do rodapé. O tratamento inclui dado sensível (participar revela orientação sexual), por isso o enquadramento é reavaliado se a comunidade crescer de forma relevante, se o tratamento passar a ter fim econômico (patrocínio, cobrança), se houver incidente de segurança ou se a ANPD pedir.

Caminho já decidido pelo mesmo gdev, para a Issue #136: a nova versão da política de privacidade publica o nome do controlador, que atua como encarregado, e o formulário de contato como único canal, sem e-mail nem telefone. Antes de publicar: documento de designação do encarregado, escrito e datado, guardado fora do repositório, e orientação jurídica sobre o formulário como único canal (Resolução CD/ANPD nº 18/2024). Não é parecer jurídico.

### Busca do login na URL do log de acesso do servidor (2026-12-08)

Decisão do gdev solicitante Luciano Vettoretti em 2026-12-08, na revisão da T029: aceitar que a busca do login (`GET users?q=`, anterior a esta feature) leve ao log de acesso do servidor web o nome ou e-mail digitado por quem procura a própria conta. O log fica só no servidor da hospedagem e é rotacionado. A candidatura e o admin enviam os dados no corpo das requisições, fora da URL. Na mesma revisão, o gdev informou que a verificação em duas etapas está ativa no painel da hospedagem, no provedor de e-mail, na Cloudflare e no GitHub da organização.

### Dados técnicos de acesso ligados à candidatura (2026-12-02)

Decisão do gdev solicitante Luciano Vettoretti em 2026-12-02: manter como está (A7). Cada evento da candidatura aponta para a observação de visita que o originou, e as requisições da sessão do candidato apontam para a sessão, o que liga a candidatura a IP, localização aproximada, aparelho e página de origem. Serve para auditoria e antiabuso e só os admins veem, na ficha. A política de privacidade já cita esses dados; o final do IP é apagado 90 dias depois do último acesso, e a localização e os dados do aparelho continuam guardados. A aba "outros" mostra aos admins e-mails nunca confirmados (B3), que podem ser de terceiros. Os dois pontos ficam como risco aceito; a T029 só os reavalia se o uso mudar.

### Aviso diário depende da cota de e-mail (2026-12-02)

Decisão do gdev solicitante Luciano Vettoretti em 2026-12-02: manter o aviso diário às 09:00 (`APP_TIMEZONE`) e aceitar que, com a cota de e-mail esgotada nesse horário, as candidaturas entrem no resumo do dia seguinte. A cota diária é uma janela móvel de 24 horas, não um dia de calendário, então nenhum horário a evita. Nada se perde: as candidaturas continuam na fila do admin.

### Reserva de cota sem estorno (2026-12-02)

Decisão do gdev solicitante Luciano Vettoretti em 2026-12-02: aceitar que `ApplicationRateLimiter::mail()` reserve as cotas da candidatura antes da global, sem devolvê-las se a global recusar. Só ocorre com a cota global cheia, quando nenhum e-mail sai de qualquer jeito. A revisão geral dos contadores encadeados, com a decisão de onde estornar, é a Issue #127 (Tech Debt, prioridade Low).

### Cota de e-mail da candidatura depende do uso do login (2026-12-02)

Decisão do gdev solicitante Luciano Vettoretti em 2026-12-02: manter a divisão do contador global de e-mail, em que a candidatura usa no máximo metade (e o login a outra parte). Num pico em que o login passe da metade, códigos e avisos de candidatura são recusados até a janela expirar. O volume atual está bem abaixo das cotas; se crescer, ajustar `RATE_LIMIT_GLOBAL_EMAIL_*` ou separar as cotas (revisão geral na Issue #127).

### Aviso diário `unknown` não é reenviado (2026-12-03)

Decisão do gdev solicitante Luciano Vettoretti em 2026-12-03: aceitar que o aviso diário marcado `unknown` (falha do servidor de e-mail no meio do envio, ou processo travado por mais de 15 minutos) não seja reenviado nem tenha reenvio manual, para nunca duplicar o aviso. Só ocorre numa falha do SMTP durante o envio. O admin pode deixar de receber o resumo daquele dia, mas as candidaturas continuam na fila; o log `applications.notification_delivery_unknown` e o status na ficha registram o caso.
