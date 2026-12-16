<?php

namespace App\Services;

use App\Models\Applicant;
use App\Models\TermsDocumentVersion;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use RuntimeException;

/**
 * Application texts and acceptances. The texts and their versions live in the database
 * (terms_documents / terms_document_versions, see the 2026_11_30 migration); this service reads the current ones.
 */
class ApplicationTerms
{
    // Statements accepted on the e-mail screen, each about a document the person can open.
    public const ENTRY_CONSENTS = ['personal_data', 'community'];

    // Simple checks of the final step; entry consents were already recorded on the e-mail screen.
    public const TERMS_STEP_CONSENTS = ['gay', 'developer', 'values', 'sfw', 'nsfw'];

    /** @var array<string, TermsDocumentVersion>|null current version per key, loaded once per instance */
    private ?array $current = null;

    /** @var array<string, string|null>|null statement key => document key */
    private ?array $documents = null;

    /** Current (latest published) version of a document or statement. */
    public function current(string $key): TermsDocumentVersion
    {
        $this->current ??= TermsDocumentVersion::query()->published()
            ->orderBy('document_key')->orderByDesc('published_at')->orderByDesc('id')->get()
            ->unique('document_key')->keyBy('document_key')->all();

        return $this->current[$key] ?? throw new RuntimeException("No published version for terms key {$key}.");
    }

    public function versionFor(string $key): string
    {
        return $this->current($key)->version;
    }

    /** The document a statement refers to (personal_data → privacy, community → proposal), if any. */
    public function documentFor(string $key): ?TermsDocumentVersion
    {
        $this->documents ??= DB::table('terms_documents')->pluck('document_key', 'key')->all();
        $document = $this->documents[$key] ?? null;

        return $document === null ? null : $this->current($document);
    }

    private function title(string $key): string
    {
        return (string) DB::table('terms_documents')->where('key', $key)->value('title');
    }

    /** Full text of each statement (as shown on the privacy page), keyed by statement. */
    public function texts(): array
    {
        return collect([...self::ENTRY_CONSENTS, ...self::TERMS_STEP_CONSENTS])
            ->mapWithKeys(fn (string $key) => [$key => $this->current($key)->body['text'] ?? ''])->all();
    }

    /** Production only takes applications when every current text was reviewed (T035). */
    public function finalized(): bool
    {
        return collect(['privacy', 'proposal', 'rules', 'progressive', ...self::ENTRY_CONSENTS, ...self::TERMS_STEP_CONSENTS])
            ->every(fn (string $key) => ! $this->current($key)->is_draft);
    }

    /**
     * Each statement about a document is at least as recent as that document. A new document comes with a new version
     * of its statements (TermsPublication::document), which is what makes earlier acceptances stop counting as current;
     * a document published alone would let them pass for the new text, so registration stays closed until they follow.
     */
    public function synchronized(): bool
    {
        $this->documents ??= DB::table('terms_documents')->pluck('document_key', 'key')->all();

        return collect($this->documents)->filter()->every(
            fn (string $document, string $statement) => $this->current($statement)->published_at->greaterThanOrEqualTo($this->current($document)->published_at));
    }

    public function publicData(): array
    {
        $privacy = $this->current('privacy');
        $proposal = $this->current('proposal');
        $rules = $this->current('rules');
        $progressive = $this->current('progressive');

        return [
            'version' => $privacy->version,
            'proposal' => ['version' => $proposal->version, 'paragraphs' => $proposal->body['paragraphs'] ?? []],
            'rules' => ['version' => $rules->version, 'paragraphs' => $rules->body['paragraphs'] ?? [], 'title' => $this->title('rules')],
            'progressive' => ['version' => $progressive->version, 'paragraphs' => $progressive->body['paragraphs'] ?? [], 'title' => $this->title('progressive')],
            'privacy_notice' => $privacy->body['notice'] ?? '',
            'privacy_sections' => $privacy->body['sections'] ?? [],
            // label: what the check shows (statements with the same label share one check); text: full statement;
            // document: what the link_text part of the label opens.
            'consents' => collect([...self::ENTRY_CONSENTS, ...self::TERMS_STEP_CONSENTS])->map(function (string $key): array {
                $version = $this->current($key);

                return [
                    'key' => $key, 'version' => $version->version, 'text' => $version->body['text'] ?? '',
                    'label' => $version->body['label'] ?? '', 'link_text' => $version->body['link_text'] ?? null,
                    'document' => $this->documentFor($key)?->document_key,
                    'step' => in_array($key, self::ENTRY_CONSENTS, true) ? 'entry' : 'terms',
                ];
            })->values()->all(),
        ];
    }

    public function validateAcceptance(array $acceptances, array $keys): void
    {
        foreach ($keys as $key) {
            if (($acceptances[$key] ?? null) !== $this->versionFor($key)) {
                throw ValidationException::withMessages(['consents' => 'Confirme todos os aceites da versão atual.']);
            }
        }
    }

    /**
     * Records the acceptance of the current version of each statement, pointing to the exact version accepted and,
     * for statements about a document, to the document version opened. Repeated acceptances keep the first moment, the
     * "opened" mark and the highest reading percentage, and only for the same document version: a receipt is never moved
     * to another document.
     */
    public function record(Applicant $applicant, array $keys, ?array $openedDocuments = null, ?array $scrolledDocuments = null): void
    {
        foreach ($keys as $key) {
            $statement = $this->current($key);
            $document = $this->documentFor($key);
            $isDocument = $document !== null;
            $opened = $openedDocuments !== null && $isDocument
                ? ($openedDocuments[$key] ?? null) === $document->version
                : null;
            $maxScrollPercent = $scrolledDocuments !== null && $isDocument && $opened === true
                ? ($scrolledDocuments[$key] ?? null)
                : null;
            $record = $applicant->consents()->firstOrCreate(
                ['consent_key' => $key, 'version' => $statement->version],
                [
                    'terms_version_id' => $statement->id,
                    'accepted_at' => now(),
                    'document_version' => $document?->version,
                    'document_version_id' => $document?->id,
                    'document_opened' => $opened,
                    'document_max_scroll_percent' => $maxScrollPercent,
                ],
            );
            if ($isDocument && ($record->document_version_id === null || $record->document_version_id === $document->id)) {
                $record->document_version = $document->version;
                $record->document_version_id = $document->id;
                $record->document_opened = $opened === true ? true : ($record->document_opened ?? $opened);
                if ($maxScrollPercent !== null) {
                    $record->document_max_scroll_percent = max($record->document_max_scroll_percent ?? 0, $maxScrollPercent);
                }
                if ($record->isDirty()) {
                    $record->save();
                }
            }
        }
    }

    public function ensureCurrent(Applicant $applicant): void
    {
        // An acceptance counts when it is of the current statement and, for a statement about a document, of the current
        // document (history without the document version is taken by the statement).
        $current = $applicant->consents()->get(['consent_key', 'version', 'document_version_id'])
            ->filter(fn ($consent) => $consent->version === $this->versionFor($consent->consent_key)
                && ($consent->document_version_id === null || $consent->document_version_id === $this->documentFor($consent->consent_key)?->id));
        $this->validateAcceptance($current->pluck('version', 'consent_key')->all(), [...self::ENTRY_CONSENTS, ...self::TERMS_STEP_CONSENTS]);
    }
}
