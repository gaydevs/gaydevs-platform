<?php

namespace App\Enums;

enum ApplicantStatus: string
{
    case Unverified = 'unverified';
    case Draft = 'draft';
    case Pending = 'pending';
    case Approved = 'approved';
    case Rejected = 'rejected';
    // An unverified application replaced by a new start with the same e-mail.
    case Abandoned = 'abandoned';
    // An unverified application whose code request hit a rate limit ("muitas tentativas").
    case RateLimited = 'rate_limited';

    public function isOpen(): bool
    {
        return match ($this) {
            self::Unverified, self::Draft, self::Pending => true,
            self::Approved, self::Rejected, self::Abandoned, self::RateLimited => false,
        };
    }
}
