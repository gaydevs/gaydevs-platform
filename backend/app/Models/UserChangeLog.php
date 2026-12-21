<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

/** Append-only record of one changed field of a user. */
class UserChangeLog extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'operation_id', 'event_key', 'user_id', 'actor_user_id', 'field',
        'old_value', 'new_value', 'reason', 'visitor_observation_id', 'occurred_at',
    ];

    protected static function booted(): void
    {
        // Every change created during an HTTP request points to that request's observation (IP, device).
        static::creating(function (self $log): void {
            $observation = app()->bound('request') ? request()->attributes->get('visitor_observation') : null;
            if ($log->visitor_observation_id === null && $observation instanceof VisitorObservation) {
                $log->visitor_observation_id = $observation->id;
            }
        });
        static::updating(fn () => throw new LogicException('User change logs are append-only.'));
        static::deleting(fn () => throw new LogicException('User change logs are append-only.'));
    }

    protected function casts(): array
    {
        return ['old_value' => 'json', 'new_value' => 'json', 'occurred_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_user_id');
    }

    public function visitorObservation(): BelongsTo
    {
        return $this->belongsTo(VisitorObservation::class);
    }
}
