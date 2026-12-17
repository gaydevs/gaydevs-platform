<?php

namespace App\Support;

use DateTimeInterface;
use Illuminate\Support\Facades\DB;

/**
 * Publishes a new version of an application document (privacy, proposal, rules, progressive) from a migration,
 * together with a new version of each statement about it, under the same version and moment. The statements keep their
 * current text; their new version is what makes earlier acceptances stop counting, so the candidate accepts again.
 * A document published alone keeps registration closed (ApplicationTerms::synchronized).
 */
final class TermsPublication
{
    /** @param array<string, mixed> $body */
    public static function document(string $key, string $version, array $body, bool $draft = false, ?DateTimeInterface $at = null): void
    {
        DB::transaction(function () use ($key, $version, $body, $draft, $at): void {
            $now = now();
            $at ??= $now;
            self::insert($key, $version, $body, $draft, $at, $now);
            foreach (DB::table('terms_documents')->where('document_key', $key)->pluck('key') as $statement) {
                $latest = DB::table('terms_document_versions')->where('document_key', $statement)->whereNotNull('published_at')
                    ->orderByDesc('published_at')->orderByDesc('id')->first();
                // A draft statement text stays a draft: publishing the document does not approve it.
                self::insert($statement, $version, json_decode($latest->body, true), $draft || (bool) $latest->is_draft, $at, $now);
            }
        });
    }

    /** @param array<string, mixed> $body */
    private static function insert(string $key, string $version, array $body, bool $draft, DateTimeInterface $at, DateTimeInterface $now): void
    {
        DB::table('terms_document_versions')->insertOrIgnore([
            'document_key' => $key, 'version' => $version, 'body' => json_encode($body, JSON_UNESCAPED_UNICODE),
            'is_draft' => $draft, 'published_at' => $at, 'created_at' => $now, 'updated_at' => $now,
        ]);
    }
}
