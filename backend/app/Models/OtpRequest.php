<?php

namespace App\Models;

use App\Enums\OtpPurpose;
use App\Enums\OtpRequestStatus;
use App\Models\Concerns\HasUuidV7;
use Database\Factories\OtpRequestFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Hash;
use LogicException;

class OtpRequest extends Model
{
    /** @use HasFactory<OtpRequestFactory> */
    use HasFactory, HasUuidV7;

    protected $guarded = [];

    protected $hidden = ['code_hash', 'code_fingerprint', 'email'];

    /**
     * Each purpose has its own subject, checked on every save through the model:
     * - login: a member (`user_id`), never an application;
     * - registration: exactly one link, the application or (proof of possession) the member whose e-mail it is;
     * - new codes carry the recipient snapshot (`email`), never blank;
     * - a saved code keeps its purpose, recipient and member.
     * Rows written by the previous release (login without `email`) stay valid; the database does not enforce these
     * rules, so the release that is still live during the deploy keeps issuing login codes.
     */
    protected static function booted(): void
    {
        static::saving(function (self $request): void {
            if (! $request->hasValidSubject()) {
                throw new LogicException('Invalid OTP subject.');
            }
        });
    }

    private function hasValidSubject(): bool
    {
        $email = $this->email;
        if ($email !== null && trim($email) === '') {
            return false;
        }
        if ($this->exists && $this->isDirty(['purpose', 'email', 'user_id'])) {
            return false;
        }
        if (! $this->exists && $email === null) {
            return false;
        }

        return match ($this->purpose ?? OtpPurpose::Login) {
            OtpPurpose::Login => $this->user_id !== null && $this->applicant_id === null,
            OtpPurpose::Registration => $email !== null && ($this->user_id === null) !== ($this->applicant_id === null),
        };
    }

    protected function casts(): array
    {
        return [
            'status' => OtpRequestStatus::class,
            'purpose' => OtpPurpose::class,
            'expires_at' => 'datetime',
            'accepted_at' => 'datetime',
            'superseded_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function applicant(): BelongsTo
    {
        return $this->belongsTo(Applicant::class);
    }

    public function visitorObservation(): BelongsTo
    {
        return $this->belongsTo(VisitorObservation::class);
    }

    public function attempts(): HasMany
    {
        return $this->hasMany(OtpAttempt::class);
    }

    public function supersededBy(): BelongsTo
    {
        return $this->belongsTo(self::class, 'superseded_by_id');
    }

    public function supersededRequests(): HasMany
    {
        return $this->hasMany(self::class, 'superseded_by_id');
    }

    public function matchesCode(string $code): bool
    {
        return Hash::check($code, $this->code_hash);
    }
}
