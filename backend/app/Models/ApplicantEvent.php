<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ApplicantEvent extends Model
{
    public $timestamps = false;

    protected $fillable = ['event_key', 'event_type', 'step', 'occurred_at', 'actor_user_id', 'visitor_observation_id'];

    protected static function booted(): void
    {
        // Every event created during an HTTP request points to that request's observation (IP, device).
        static::creating(function (self $event): void {
            $observation = app()->bound('request') ? request()->attributes->get('visitor_observation') : null;
            if ($event->visitor_observation_id === null && $observation instanceof VisitorObservation) {
                $event->visitor_observation_id = $observation->id;
            }
        });
    }

    protected function casts(): array
    {
        return ['occurred_at' => 'datetime'];
    }

    public function applicant(): BelongsTo
    {
        return $this->belongsTo(Applicant::class);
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
