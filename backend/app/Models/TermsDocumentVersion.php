<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * One version of a document (privacy, proposal) or statement (gay, developer, sfw...). Published versions are
 * never edited: a new text is a new version. The current one is the latest with published_at in the past.
 *
 * @property array<string, mixed> $body
 */
class TermsDocumentVersion extends Model
{
    protected $fillable = ['document_key', 'version', 'body', 'is_draft', 'published_at'];

    protected function casts(): array
    {
        return ['body' => 'array', 'is_draft' => 'boolean', 'published_at' => 'datetime'];
    }

    /** @param Builder<self> $query */
    public function scopePublished(Builder $query): void
    {
        $query->whereNotNull('published_at')->where('published_at', '<=', now());
    }
}
