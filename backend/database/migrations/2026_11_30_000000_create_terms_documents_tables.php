<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Application texts in the database, versioned (privacy notice, proposal and the statements the candidate checks).
 *
 * - terms_documents: one row per document or statement; a statement may point to the document it refers to.
 * - terms_document_versions: immutable once published. The current version of a key is the latest one with
 *   published_at in the past (no pointer to keep in sync, and it shows which text was in force at any date).
 *   is_draft keeps the T035 gate: production only accepts applications when no current version is a draft.
 * - applicant_consents points to the exact statement version accepted and the document version opened.
 *
 * New texts arrive as new migrations inserting versions (reviewed in the pull request, applied by the deploy's
 * `migrate --force`); published versions are never edited.
 */
return new class extends Migration
{
    private const DRAFT_STATEMENTS = '2026-11-30-draft-6';

    private const PRIVACY = '2026-11-28-draft-5';

    private const PROPOSAL = '2026-11-28-draft-1';

    public function up(): void
    {
        Schema::create('terms_documents', function (Blueprint $table): void {
            $table->string('key', 64)->primary();
            $table->string('kind', 16); // document | statement
            $table->string('title');
            // A statement about a document (personal_data → privacy, community → proposal).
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
        Schema::table('applicant_consents', function (Blueprint $table): void {
            $table->foreignId('terms_version_id')->nullable()->after('version')->constrained('terms_document_versions')->restrictOnDelete();
            $table->foreignId('document_version_id')->nullable()->after('document_version')->constrained('terms_document_versions')->restrictOnDelete();
        });

        $now = now();
        $documents = [
            ['privacy', 'document', 'Política de privacidade', null],
            ['proposal', 'document', 'Proposta da comunidade', null],
            ['personal_data', 'statement', 'Ciência da política de privacidade', 'privacy'],
            ['community', 'statement', 'Conhecimento da proposta', 'proposal'],
            ['gay', 'statement', 'Ser gay', null],
            ['developer', 'statement', 'Estudar ou trabalhar com desenvolvimento', null],
            ['sfw', 'statement', 'Regras do grupo SFW', null],
            ['nsfw', 'statement', 'Regras do grupo NSFW', null],
        ];
        DB::table('terms_documents')->insert(array_map(fn (array $row): array => [
            'key' => $row[0], 'kind' => $row[1], 'title' => $row[2], 'document_key' => $row[3], 'created_at' => $now, 'updated_at' => $now,
        ], $documents));

        $versions = [
            ['privacy', self::PRIVACY, [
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
            ['proposal', self::PROPOSAL, ['paragraphs' => [
                'O gaydevs surgiu da necessidade de encontrar apoio mútuo e sem julgamentos num setor de tecnologia dominado por homens brancos, héteros e conservadores. A gente queria ter com quem falar de carreira, tirar dúvidas e dividir os perrengues da vida dev sem precisar explicar o que é ser gay nesse meio.',
                'Desse apoio nasceram amizades, as partidas online do jogaydev, os meetups e os rolês. A gente também passou a ir em comitiva a eventos de tecnologia e criou espaços como os gdevs talks e o gdevs summit pra trocar conhecimento, de conversas sobre carreira a propostas de apresentações técnicas.',
                'O apoio continua no dia a dia, na troca de vagas, indicações e experiências. Tem espaço pra participar do seu jeito: jogar com a galera, compartilhar uma oportunidade ou puxar o próximo encontro.',
            ]]],
            // label: exactly what the check shows; text: the full statement (privacy page); link_text: the part of
            // the label that opens the document.
            ['personal_data', self::PRIVACY, [
                'label' => 'estou ciente da política de privacidade', 'link_text' => 'política de privacidade',
                'text' => 'Autorizo o tratamento dos meus dados pessoais e sensíveis, inclusive a informação sobre orientação sexual, para analisar minha candidatura, administrar a comunidade e conhecer o perfil dos integrantes, conforme o aviso de privacidade.',
            ]],
            ['community', self::PROPOSAL, [
                'label' => 'conheça nossa proposta', 'link_text' => 'proposta',
                'text' => 'Conheço a proposta de uma comunidade engajada e coesa, não necessariamente grande.',
            ]],
            ['gay', self::DRAFT_STATEMENTS, ['label' => 'sou gay', 'text' => 'sou gay']],
            ['developer', self::DRAFT_STATEMENTS, ['label' => 'estudo ou trabalho com desenvolvimento de software', 'text' => 'estudo ou trabalho com desenvolvimento de software']],
            ['sfw', self::DRAFT_STATEMENTS, [
                'label' => 'entendi as regras dos grupos SFW e NSFW',
                'text' => 'Li e aceito as regras básicas do grupo principal SFW, primeiro grupo de ingresso: respeito, convivência e ausência de conteúdo adulto ou flerte.',
            ]],
            ['nsfw', self::DRAFT_STATEMENTS, [
                'label' => 'entendi as regras dos grupos SFW e NSFW',
                'text' => 'Respeitarei a restrição de conteúdo adulto e flerte ao único grupo NSFW.',
            ]],
        ];
        DB::table('terms_document_versions')->insert(array_map(fn (array $row): array => [
            'document_key' => $row[0], 'version' => $row[1], 'body' => json_encode($row[2], JSON_UNESCAPED_UNICODE),
            'is_draft' => true, 'published_at' => $now, 'created_at' => $now, 'updated_at' => $now,
        ], $versions));

        // Existing acceptances point to the version they accepted, when that version is known.
        foreach (DB::table('terms_document_versions')->get(['id', 'document_key', 'version']) as $version) {
            DB::table('applicant_consents')->where('consent_key', $version->document_key)->where('version', $version->version)
                ->update(['terms_version_id' => $version->id]);
        }
        foreach ([['personal_data', 'privacy'], ['community', 'proposal']] as [$statement, $document]) {
            foreach (DB::table('terms_document_versions')->where('document_key', $document)->get(['id', 'version']) as $version) {
                DB::table('applicant_consents')->where('consent_key', $statement)->where('document_version', $version->version)
                    ->update(['document_version_id' => $version->id]);
            }
        }
    }

    public function down(): void
    {
        Schema::table('applicant_consents', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('document_version_id');
            $table->dropConstrainedForeignId('terms_version_id');
        });
        Schema::dropIfExists('terms_document_versions');
        Schema::dropIfExists('terms_documents');
    }
};
