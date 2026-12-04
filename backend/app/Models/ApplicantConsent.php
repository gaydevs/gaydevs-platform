<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ApplicantConsent extends Model
{
    public $timestamps = false;

    protected $fillable = ['consent_key', 'version', 'terms_version_id', 'accepted_at', 'document_version', 'document_version_id', 'document_opened', 'document_max_scroll_percent'];

    protected function casts(): array
    {
        return ['accepted_at' => 'datetime', 'document_opened' => 'boolean', 'document_max_scroll_percent' => 'integer'];
    }

    public function applicant(): BelongsTo
    {
        return $this->belongsTo(Applicant::class);
    }
}
