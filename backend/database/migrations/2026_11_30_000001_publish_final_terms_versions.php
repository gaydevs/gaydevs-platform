<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Publishes the final application texts (T035), approved by the requesting gdev on 2026-11-30: the same wording
 * as the last drafts, which stay in the table for the acceptances that point to them.
 */
return new class extends Migration
{
    private const VERSION = '2026-11-30';

    public function up(): void
    {
        $versions = [
            ['privacy', [
                'notice' => 'Usamos seus dados pessoais e sensíveis para analisar a candidatura, administrar a comunidade e conhecer o perfil dos integrantes. Consulte a política de privacidade e fale com a administração pelos contatos do rodapé.',
                'sections' => [
                    ['id' => 'responsavel', 'title' => 'Responsável e contato', 'text' => 'A pessoa física responsável pela administração do GayDevs é a controladora dos dados. Sua identificação e o atendimento aos titulares estão disponíveis pelos canais de contato da administração no rodapé de todas as páginas.'],
                    ['id' => 'dados', 'title' => 'Dados e finalidades', 'text' => 'Tratamos e-mail, nome, WhatsApp, links de perfis, origem da candidatura, interesse em colaboração, aceites, etapas e decisões para cadastro, admissão e administração da comunidade. Como a comunidade é gay, participar dela revela diversidade sexual da pessoa. Por isso, esse dado é sensível por natureza. Não é possível administrar a comunidade sem tratar dados sensíveis. Usamos consentimento específico para os dados da candidatura; registros de autenticação, cookies necessários, IP e controles antispam servem à segurança, à prevenção de fraude e ao funcionamento da plataforma. Não publicamos dados de candidatos.'],
                    ['id' => 'perfis', 'title' => 'Perfis externos', 'text' => 'Consultamos os perfis que você informa e os dados a que temos acesso legítimo, inclusive informações não públicas disponibilizadas por você, para validar links e analisar candidaturas. Não solicitamos senhas nem contornamos restrições de acesso. A composição do perfil da comunidade usa informações necessárias a essa finalidade, preferencialmente agregadas.'],
                    ['id' => 'compartilhamento', 'title' => 'Acesso e compartilhamento', 'text' => 'Os dados cadastrais são acessíveis à administração autorizada. Hospedagem, e-mail e proteção antispam processam os dados necessários à operação; a validação do GitHub consulta o identificador informado. Esses serviços podem envolver tratamento fora do Brasil. Não comercializamos dados pessoais nem publicamos candidaturas.'],
                    ['id' => 'retencao', 'title' => 'Retenção e segurança', 'text' => 'Preservamos registros enquanto necessários às finalidades informadas, ao histórico e à prevenção de fraudes e abusos, com fundamento legal aplicável e acesso restrito. Não há exclusão automática. Quando a conservação deixar de ser justificada, avaliamos eliminação ou anonimização, inclusive por solicitação.'],
                    ['id' => 'direitos', 'title' => 'Seus direitos', 'text' => 'Você pode solicitar gratuitamente confirmação e acesso, correção, anonimização, bloqueio ou eliminação quando cabível, informação sobre compartilhamento, portabilidade conforme regulamentação, revisão de decisões automatizadas quando aplicável, revogação do consentimento e informações sobre suas consequências. A recusa ou revogação dos aceites necessários pode impedir a candidatura ou a continuidade da participação. Você também pode peticionar à ANPD. Contate a administração pelos links do rodapé.'],
                ],
            ]],
            ['proposal', ['paragraphs' => [
                'O gaydevs surgiu da necessidade de encontrar apoio mútuo e sem julgamentos num setor de tecnologia dominado por homens brancos, héteros e conservadores. A gente queria ter com quem falar de carreira, tirar dúvidas e dividir os perrengues da vida dev sem precisar explicar o que é ser gay nesse meio.',
                'Desse apoio nasceram amizades, as partidas online do jogaydev, os meetups e os rolês. A gente também passou a ir em comitiva a eventos de tecnologia e criou espaços como os gdevs talks e o gdevs summit pra trocar conhecimento, de conversas sobre carreira a propostas de apresentações técnicas.',
                'O apoio continua no dia a dia, na troca de vagas, indicações e experiências. Tem espaço pra participar do seu jeito: jogar com a galera, compartilhar uma oportunidade ou puxar o próximo encontro.',
            ]]],
            // label: exactly what the check shows; text: the full statement (privacy page); link_text: the part of
            // the label that opens the document.
            ['personal_data', [
                'label' => 'estou ciente da política de privacidade', 'link_text' => 'política de privacidade',
                'text' => 'Autorizo o tratamento dos meus dados pessoais e sensíveis, inclusive a informação sobre orientação sexual, para analisar minha candidatura, administrar a comunidade e conhecer o perfil dos integrantes, conforme o aviso de privacidade.',
            ]],
            ['community', [
                'label' => 'conheça nossa proposta', 'link_text' => 'proposta',
                'text' => 'Conheço a proposta de uma comunidade engajada e coesa, não necessariamente grande.',
            ]],
            ['gay', ['label' => 'sou gay', 'text' => 'sou gay']],
            ['developer', ['label' => 'estudo ou trabalho com desenvolvimento de software', 'text' => 'estudo ou trabalho com desenvolvimento de software']],
            ['sfw', [
                'label' => 'entendi as regras dos grupos SFW e NSFW',
                'text' => 'Li e aceito as regras básicas do grupo principal SFW, primeiro grupo de ingresso: respeito, convivência e ausência de conteúdo adulto ou flerte.',
            ]],
            ['nsfw', [
                'label' => 'entendi as regras dos grupos SFW e NSFW',
                'text' => 'Respeitarei a restrição de conteúdo adulto e flerte ao único grupo NSFW.',
            ]],
        ];
        // now(), not a fixed date: the final versions must be newer than the drafts inserted in the same deploy.
        $now = now();
        DB::table('terms_document_versions')->insert(array_map(fn (array $row): array => [
            'document_key' => $row[0], 'version' => self::VERSION, 'body' => json_encode($row[1], JSON_UNESCAPED_UNICODE),
            'is_draft' => false, 'published_at' => $now, 'created_at' => $now, 'updated_at' => $now,
        ], $versions));
    }

    public function down(): void
    {
        // Refused by the foreign keys once someone accepted a final version, which keeps that history.
        DB::table('terms_document_versions')->where('version', self::VERSION)->delete();
    }
};
