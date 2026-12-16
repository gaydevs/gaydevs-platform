# Privacidade — procedimentos internos do GayDevs

Issue #113 / T029. Política pública: diálogo `#privacy`, que abre sobre qualquer página (link no rodapé); textos versionados no banco (`terms_document_versions`). Não registrar nomes civis, contatos particulares de candidatos, documentos ou solicitações de titulares neste repositório. Esta orientação operacional não é certificação de conformidade.

## Responsabilidade e contato

O controlador é a pessoa física responsável pela administração. O gdev solicitante aprovou não divulgar seu nome civil na página; usar os contatos da administração no rodapé. Antes de ativar o cadastro, confirmar que há canal que funciona sem login e que o titular consegue obter prontamente a identificação do controlador. Administradores autorizados atuam sob sua orientação. Não presumir dispensa de encarregado ou regime de pequeno porte: verificar enquadramento, inclusive alto risco.

## Registro simplificado do tratamento

| Dados | Finalidade | Fundamento a validar pelo controlador | Destino/acesso |
| --- | --- | --- | --- |
| E-mail, OTP, sessão e cookies necessários | Verificação e autenticação | Consentimento na candidatura; prevenção de fraude/segurança quando aplicável | Backend e provedor de e-mail |
| Identificação, WhatsApp, links, origem, colaboração | Análise de candidatura e gestão de membros | Consentimento específico/informado | Administração autorizada |
| Data de nascimento (idade e signo só calculados, não gravados) | Confirmar maioridade, apoiar a análise da candidatura e estatísticas agregadas | Consentimento específico/informado; menores de 12 exigem consentimento de um dos pais (art. 14) | Administração autorizada; a lista mostra só a marca "menor de 18" |
| Condição de participante e aceites (podem revelar orientação sexual) | Admissão, administração, evidência de aceite | Art. 11 I LGPD; outras hipóteses do art. 11 somente quando efetivamente aplicáveis | Administração autorizada |
| Identificador de perfil informado e dados disponibilizados pelo titular | Análise da candidatura | Autorização específica; conferência manual da administração, sem consulta automatizada | Administração |
| IP, visitor observations, logs técnicos, antispam | Segurança, prevenção de abuso, operação | Avaliar hipótese aplicável por categoria, minimização e retenção | Hospedagem, Turnstile, administração |
| Eventos, decisões, observações e histórico | Curadoria, evidência de fraude/abuso e defesa de direitos | Finalidade e base legal documentadas individualmente; dados sensíveis exigem art. 11 | Administração autorizada |

Não inferir orientação sexual de perfis nem coletar dados de terceiros. A autorização abrange dados disponibilizados pelo titular, inclusive não públicos quando legitimamente acessíveis, sem contornar restrições de acesso, solicitar senhas ou coletar dados de terceiros. Não implementa scraping ou nova captura automatizada. Definir escopo e base legal antes de novas coletas; preferir estatísticas efetivamente anônimas. Não publicar candidaturas. Nenhum dado pessoal de candidatos deve constar em commits, issues, PRs ou logs de QA.

## Retenção

Preservar histórico enquanto necessário à finalidade e fundamento legal; sem exclusão automática nesta feature. Avaliar necessidade na mudança de finalidade, saída, recusa ou solicitação. Registrar justificativa para conservação excepcional conforme arts. 15–16 e 11 da LGPD, restringir acesso; eliminar ou anonimizar quando não houver fundamento. Considerar cópias, backups, OTP, logs, eventos, FKs e impacto sobre login. Não executar exclusão destrutiva diretamente em produção sem plano, autorização, backup e verificação. Não utilizar backup para restaurar dados cuja exclusão foi deferida.

## Atendimento aos titulares

Receber via contatos do rodapé; confirmar recebimento, verificar identidade proporcionalmente (preferir prova de controle do e-mail, sem pedir documentos desnecessários). Responder gratuitamente: confirmação/acesso, correção, bloqueio, anonimização/eliminação, compartilhamento, portabilidade conforme regulamentação, revogação e consequências, e demais direitos aplicáveis. Confirmação/acesso simplificado imediato ou declaração completa em até 15 dias conforme art. 19; verificar prazos legais dos demais pedidos. Registrar solicitação, avaliação, resposta e execução em armazenamento restrito, não no GitHub. Se negar total/parcialmente, informar motivo legal e direito de petição à ANPD. Revogar consentimento impede tratamento baseado nele, salvo fundamento independente demonstrado; interromper novos usos e avaliar efeito sobre participação.

### Data de nascimento de menores

- **Menor de 18 anos.** A candidatura para na etapa da data de nascimento, em `draft`, e não pode ser enviada; a pessoa é orientada a falar com a administração pelo WhatsApp. A data gravada não pode ser alterada pelo candidato. Ao completar 18 anos, a pessoa retoma pelo código do e-mail e continua do ponto salvo.
- **Correção da data (erro de digitação).** Confirmar a identidade pelo controle do e-mail ou pelo WhatsApp da candidatura, registrar o pedido no armazenamento restrito e corrigir `applicants.birth_date` diretamente no banco, com backup e sem alterar os demais campos. Se a idade corrigida for de maior de 18, a candidatura continua da etapa da data na próxima entrada.
- **Menor de 12 anos.** A ficha do admin mostra o aviso. Dado de criança só pode ser mantido com consentimento específico de um dos pais (art. 14 da LGPD), que a plataforma não coleta. Conversar com a pessoa, se fizer sentido, e anonimizar a candidatura direto no banco, com backup antes, numa única transação e nesta ordem (as chaves estrangeiras impedem outra):
  1. Reunir as candidaturas do mesmo e-mail normalizado: a atual e as anteriores `abandoned` ou `rate_limited`, que guardam o mesmo endereço.
  2. Apagar os códigos de cadastro: primeiro as linhas de `otp_attempts` cujo `otp_request_id` ou `matched_otp_request_id` aponte para um `otp_requests` com `purpose = registration` e com esse `email` ou com o `applicant_id` de uma dessas candidaturas; depois esses `otp_requests`. Eles guardam o e-mail original e, por `visitor_observation_id` (obrigatório), o IP, a localização e o aparelho de cada pedido e tentativa; por isso são apagados, e não só desligados. A substituição de código é feita por e-mail e pode ligar códigos de candidaturas diferentes por `superseded_by_id`: apagar o conjunto inteiro.
  3. Encerrar as sessões em `applicant_sessions` (`ended_at`, `end_reason`) e esvaziar `visitor_observations.applicant_session_id` das sessões dessas candidaturas.
  4. Esvaziar `applicant_events.visitor_observation_id` dessas candidaturas.
  5. Em cada candidatura, apagar nome, WhatsApp, perfis, origem, texto de colaboração, data de nascimento e notas internas, e substituir o e-mail por um endereço inválido único.
  6. Conferir com consultas que nenhuma linha restante contém o e-mail original nem liga essas candidaturas a uma observação.

  Ficam estado, datas, eventos, aceites e a notificação ao admin, que não identificam a pessoa. As observações apagadas da ligação continuam como tráfego do site, sem vínculo com a candidatura. Registrar a execução no armazenamento restrito, não no GitHub.

## Segurança, incidentes e fornecedores

- Acesso administrativo mínimo, MFA nos provedores, segredos fora do repositório, HTTPS/cookies seguros, backups protegidos e restore ensaiado. Revisar permissões quando admins mudarem; não enviar dados de candidatos por grupos ou mensageria desnecessária.
- Backups do banco: o da hospedagem e uma cópia local da administração. A cópia local fica criptografada (arquivo com senha forte ou disco criptografado), com acesso só da administração, e a senha não fica junto do arquivo nem no repositório. Ao eliminar ou anonimizar dados a pedido, registrar a data para não restaurá-los de cópias anteriores, como a política de privacidade informa.
- Confirmar quem opera hospedagem, SMTP, Cloudflare Turnstile, armazenamento/backup; verificar contratos, localização, dados enviados, subprocessadores, retenção e mecanismo de transferência internacional quando aplicável (Resolução ANPD 19/2024). Não afirmar que contrato ou mecanismo foi validado sem evidência. Avaliar também consulta pública ao GitHub e acesso manual aos outros perfis. Proibir capturas adicionais sem avaliação.
- Incidente: conter acesso, preservar evidência restrita, revogar credenciais quando necessário, apurar dados e titulares afetados, avaliar risco relevante (incluindo exposição da orientação sexual), registrar decisões e mitigação. Comunicar ANPD e titulares quando exigido, usando prazo geral de três dias úteis da ciência; não presumir prazo ampliado sem verificar enquadramento. Manter registro dos incidentes, inclusive não comunicados, por ao menos cinco anos conforme regulamento.
- Antes do release: confirmar canal real, identificação acessível, revisão de bases legais/fornecedores/transferências, política e versão aprovadas, logs/proxy, backups, incidentes e acessos; testar fluxo HTTPS isolado. Registrar evidências e responsável sem divulgar dados pessoais. Não publicar o release antes dos gates; texto novo só entra como final (`is_draft = false`) depois de aprovado.

Referências: [LGPD](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm), [comunicação de incidentes — ANPD](https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis), [Resolução 19/2024](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024).
