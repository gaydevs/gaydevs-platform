<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * The progressive proposal (A3 of the approval list, 2026-12-01): a new paragraph in the community proposal, a text of
 * its own (document `progressive`) that opens from a new check on the final step, and the statement of that check
 * (`values`). The proposal gets a new version, so the texts published on 2026-11-30 stay as they were. Applications
 * still in progress confirm the final step again, because their acceptances lack the new statement.
 */
return new class extends Migration
{
    private const VERSION = '2026-12-01';

    public function up(): void
    {
        $now = now();
        DB::table('terms_documents')->insert([
            ['key' => 'progressive', 'kind' => 'document', 'title' => 'Proposta progressista e de esquerda', 'document_key' => null, 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'values', 'kind' => 'statement', 'title' => 'Proposta progressista e de esquerda (aceite)', 'document_key' => 'progressive', 'created_at' => $now, 'updated_at' => $now],
        ]);

        $proposal = json_decode((string) DB::table('terms_document_versions')->where('document_key', 'proposal')
            ->orderByDesc('published_at')->orderByDesc('id')->value('body'), true);
        // The new paragraph comes before the closing one ("uma comunidade engajada e coesa").
        $closing = array_pop($proposal['paragraphs']);
        $proposal['paragraphs'][] = 'O gaydevs é uma comunidade progressista e de esquerda. O apoio mútuo que a gente busca nasce da luta por direitos e por mais diversidade na tecnologia, e a gente espera que quem entra concorde com isso.';
        $proposal['paragraphs'][] = $closing;

        $versions = [
            ['proposal', $proposal],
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
            'document_key' => $row[0], 'version' => self::VERSION, 'body' => json_encode($row[1], JSON_UNESCAPED_UNICODE),
            'is_draft' => false, 'published_at' => $now, 'created_at' => $now, 'updated_at' => $now,
        ], $versions));
    }

    public function down(): void
    {
        // Refused by the foreign keys once someone accepted a new version, which keeps that history.
        DB::table('terms_document_versions')->where('version', self::VERSION)->whereIn('document_key', ['proposal', 'progressive', 'values'])->delete();
        DB::table('terms_documents')->where('key', 'values')->delete();
        DB::table('terms_documents')->where('key', 'progressive')->delete();
    }
};
