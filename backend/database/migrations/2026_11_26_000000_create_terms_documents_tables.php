<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Application texts in the database, versioned (privacy notice, proposal, group rules, progressive proposal and the
 * statements the candidate checks), published as the final texts approved by the requesting gdev (2026-11-30 and
 * 2026-12-01).
 *
 * - terms_documents: one row per document or statement; a statement may point to the document it refers to.
 * - terms_document_versions: immutable once published. The current version of a key is the latest one with
 *   published_at in the past (no pointer to keep in sync, and it shows which text was in force at any date).
 *   is_draft keeps the T035 gate: production only accepts applications when no current version is a draft.
 * - applicant_consents points to the exact statement version accepted and the document version opened.
 *
 * This file is edited in place until the first deploy. From then on, new texts arrive as new migrations inserting
 * versions (reviewed in the pull request, applied by the deploy's `migrate --force`); published versions are never
 * edited.
 */
return new class extends Migration
{
    private const VERSION = '2026-11-30';

    /** The proposal gained the progressive paragraph and the final check came with its own text (A3, 2026-12-01). */
    private const PROGRESSIVE_VERSION = '2026-12-01';

    private const PROGRESSIVE_KEYS = ['proposal', 'progressive', 'values'];

    public function up(): void
    {
        Schema::create('terms_documents', function (Blueprint $table): void {
            $table->string('key', 64)->primary();
            $table->string('kind', 16); // document | statement
            $table->string('title');
            // A statement about a document (personal_data → privacy, community → proposal, sfw/nsfw → rules, values → progressive).
            $table->string('document_key', 64)->nullable();
            $table->timestamps();
        });
        Schema::create('terms_document_versions', function (Blueprint $table): void {
            $table->id();
            $table->string('document_key', 64);
            $table->string('version', 64);
            // document: {notice?, sections?, paragraphs?}; statement: {label, text, link_text?}
            $table->json('body');
            $table->boolean('is_draft')->default(true);
            $table->timestamp('published_at')->nullable();
            $table->timestamps();
            $table->foreign('document_key')->references('key')->on('terms_documents')->restrictOnDelete();
            $table->unique(['document_key', 'version']);
            $table->index(['document_key', 'published_at']);
        });

        $now = now();
        $documents = [
            ['privacy', 'document', 'Política de privacidade', null],
            ['proposal', 'document', 'Proposta da comunidade', null],
            ['rules', 'document', 'Regras dos grupos', null],
            ['progressive', 'document', 'Proposta progressista e de esquerda', null],
            ['personal_data', 'statement', 'Ciência da política de privacidade', 'privacy'],
            ['community', 'statement', 'Conhecimento da proposta', 'proposal'],
            ['gay', 'statement', 'Ser gay', null],
            ['developer', 'statement', 'Estudar ou trabalhar com desenvolvimento', null],
            ['sfw', 'statement', 'Regras do grupo SFW', 'rules'],
            ['nsfw', 'statement', 'Regras do grupo NSFW', 'rules'],
            ['values', 'statement', 'Proposta progressista e de esquerda (aceite)', 'progressive'],
        ];
        DB::table('terms_documents')->insert(array_map(fn (array $row): array => [
            'key' => $row[0], 'kind' => $row[1], 'title' => $row[2], 'document_key' => $row[3], 'created_at' => $now, 'updated_at' => $now,
        ], $documents));

        $versions = [
            ['privacy', [
                'notice' => 'Usamos seus dados pessoais e sensíveis para analisar a candidatura, administrar a comunidade e conhecer o perfil dos integrantes. Consulte a política de privacidade e fale com a administração pelos contatos do rodapé.',
                'sections' => [
                    ['id' => 'responsavel', 'title' => 'Responsável e contato', 'text' => 'A pessoa física responsável pela administração do GayDevs é a controladora dos dados. Sua identificação e o atendimento aos titulares estão disponíveis pelos canais de contato da administração no rodapé de todas as páginas.'],
                    ['id' => 'dados', 'title' => 'Dados e finalidades', 'text' => 'Tratamos e-mail, nome, data de nascimento, WhatsApp, links de perfis, origem da candidatura, interesse em colaboração, aceites, etapas e decisões para cadastro, admissão e administração da comunidade. A data de nascimento serve para confirmar a maioridade, apoiar a análise da candidatura e compor estatísticas agregadas da comunidade; a candidatura de quem tem menos de 18 anos fica parada até a maioridade, com orientação para falar com a administração. Como a comunidade é gay, participar dela revela diversidade sexual da pessoa. Esse dado é sensível por natureza e não é possível administrar a comunidade sem tratar dados sensíveis. Usamos consentimento específico para os dados da candidatura; registros de autenticação, cookies necessários, IP e controles antispam servem à segurança, à prevenção de fraude e ao funcionamento da plataforma. Não publicamos dados de candidatos.'],
                    ['id' => 'acesso', 'title' => 'Dados de acesso e leitura', 'text' => 'Registramos dados técnicos de cada acesso: endereço IP, país, cidade e provedor aproximados obtidos a partir dele, navegador, sistema operacional, tipo de aparelho, idioma, a página ou operação acessada e, nas páginas públicas, a página de onde você veio. Durante a candidatura, esses registros ficam ligados a ela, para segurança e prevenção de fraude. Também registramos se você abriu a proposta, a política de privacidade e as regras dos grupos e até onde rolou cada texto, como parte do registro do aceite; a administração vê essa informação.'],
                    ['id' => 'perfis', 'title' => 'Perfis externos', 'text' => 'Consultamos os perfis que você informa e os dados a que temos acesso legítimo, inclusive informações não públicas disponibilizadas por você, para analisar candidaturas. Não solicitamos senhas nem contornamos restrições de acesso. A composição do perfil da comunidade usa informações necessárias a essa finalidade, preferencialmente agregadas.'],
                    ['id' => 'compartilhamento', 'title' => 'Acesso e compartilhamento', 'text' => 'Os dados cadastrais são acessíveis à administração autorizada. Hospedagem, e-mail e proteção antispam processam os dados necessários à operação. Esses serviços podem envolver tratamento fora do Brasil. Não comercializamos dados pessoais nem publicamos candidaturas.'],
                    ['id' => 'retencao', 'title' => 'Retenção e segurança', 'text' => 'Preservamos registros enquanto necessários às finalidades informadas, ao histórico e à prevenção de fraudes e abusos, com fundamento legal aplicável e acesso restrito. Candidaturas não são excluídas automaticamente. No histórico de acesso, o final do endereço IP é apagado 90 dias depois do último acesso feito por ele; a localização aproximada e os dados do aparelho continuam guardados. Quando a conservação deixar de ser justificada, avaliamos eliminação ou anonimização, inclusive por solicitação. Mantemos cópias de segurança do banco de dados na hospedagem e em armazenamento local da administração, com acesso restrito e criptografia; dados eliminados ou anonimizados a pedido não são restaurados a partir dessas cópias.'],
                    ['id' => 'direitos', 'title' => 'Seus direitos', 'text' => 'Você pode solicitar confirmação e acesso, correção, anonimização, bloqueio ou eliminação quando cabível, informação sobre compartilhamento, portabilidade conforme regulamentação, revisão de decisões automatizadas quando aplicável, revogação do consentimento e informações sobre suas consequências. A recusa ou revogação dos aceites necessários pode impedir a candidatura ou a continuidade da participação. Você também pode peticionar à ANPD. Contate a administração pelos links do rodapé.'],
                ],
            ]],
            ['proposal', ['paragraphs' => [
                'O gaydevs surgiu da necessidade de encontrar apoio mútuo e sem julgamentos num setor de tecnologia dominado por homens brancos, héteros e conservadores. A gente queria ter com quem falar de carreira, tirar dúvidas e dividir os perrengues da vida dev sem precisar explicar o que é ser gay nesse meio.',
                'Desse apoio nasceram amizades, as partidas online do jogaydev, os meetups e os rolês. A gente também passou a ir em comitiva a eventos de tecnologia e criou espaços como os gdevs talks e o gdevs summit pra trocar conhecimento, de conversas sobre carreira a propostas de apresentações técnicas.',
                'O apoio continua no dia a dia, na troca de vagas, indicações e experiências. Tem espaço pra participar do seu jeito: jogar com a galera, compartilhar uma oportunidade ou puxar o próximo encontro.',
                'O gaydevs é uma comunidade progressista e de esquerda. O apoio mútuo que a gente busca nasce da luta por direitos e por mais diversidade na tecnologia, e a gente espera que quem entra concorde com isso.',
                'A gente quer uma comunidade engajada e coesa, não necessariamente grande.',
            ]]],
            ['rules', ['paragraphs' => [
                'Grupo principal (SFW): é o primeiro grupo de ingresso. Valem respeito e convivência; não há conteúdo adulto nem flerte.',
                'Grupo NSFW: é o único em que há conteúdo adulto e flerte.',
            ]]],
            // label: exactly what the check shows; text: the full statement (privacy page); link_text: the part of
            // the label that opens the document.
            ['personal_data', [
                'label' => 'autorizo o tratamento dos meus dados, conforme política de privacidade', 'link_text' => 'política de privacidade',
                'text' => 'Autorizo o tratamento dos meus dados pessoais e sensíveis, inclusive a informação sobre orientação sexual, para analisar minha candidatura, administrar a comunidade e conhecer o perfil dos integrantes, conforme o aviso de privacidade.',
            ]],
            ['community', [
                'label' => 'conheço a proposta', 'link_text' => 'proposta',
                'text' => 'Conheço a proposta do gaydevs.',
            ]],
            ['gay', ['label' => 'sou gay', 'text' => 'sou gay']],
            ['developer', ['label' => 'estudo ou trabalho com desenvolvimento de software', 'text' => 'estudo ou trabalho com desenvolvimento de software']],
            ['sfw', [
                'label' => 'entendi as regras dos grupos SFW e NSFW', 'link_text' => 'regras dos grupos SFW e NSFW',
                'text' => 'Grupo principal (SFW): é o primeiro grupo de ingresso. Valem respeito e convivência; não há conteúdo adulto nem flerte.',
            ]],
            ['nsfw', [
                'label' => 'entendi as regras dos grupos SFW e NSFW', 'link_text' => 'regras dos grupos SFW e NSFW',
                'text' => 'Grupo NSFW: é o único em que há conteúdo adulto e flerte.',
            ]],
            ['progressive', ['paragraphs' => [
                'O gaydevs é uma comunidade progressista e de esquerda.',
                'Isso orienta como a gente se organiza e quem a gente quer por perto: pessoas que respeitam a diversidade e a luta por direitos, dentro e fora da comunidade.',
                'Antes de entrar, é preciso entender essa proposta e estar de acordo com ela.',
            ]]],
            ['values', [
                'label' => 'entendi a proposta progressista e de esquerda da comunidade', 'link_text' => 'proposta progressista e de esquerda',
                'text' => 'Entendi a proposta progressista e de esquerda da comunidade e estou de acordo com ela.',
            ]],
        ];
        DB::table('terms_document_versions')->insert(array_map(fn (array $row): array => [
            'document_key' => $row[0], 'body' => json_encode($row[1], JSON_UNESCAPED_UNICODE),
            'version' => in_array($row[0], self::PROGRESSIVE_KEYS, true) ? self::PROGRESSIVE_VERSION : self::VERSION,
            'is_draft' => false, 'published_at' => $now, 'created_at' => $now, 'updated_at' => $now,
        ], $versions));
    }

    public function down(): void
    {
        Schema::dropIfExists('terms_document_versions');
        Schema::dropIfExists('terms_documents');
    }
};
