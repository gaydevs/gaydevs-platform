<?php

namespace App\Http\Resources;

use App\Models\User;
use App\Models\UserChangeLog;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * What the member's sheet shows as tags: where they came from, since when, when they
 * were deactivated and when they were last seen. Admin-only, like the whole area.
 *
 * @mixin User
 */
class MemberProfileResource extends JsonResource
{
    public static $wrap = null;

    /** @param  Collection<int, UserChangeLog>  $history  Most recent first. */
    public function __construct(User $user, private readonly Collection $history)
    {
        parent::__construct($user);
    }

    public function toArray(Request $request): array
    {
        $lastSeen = $this->authenticatedSessions()->max('last_seen_at');

        return [
            'applicant_id' => $this->applicant_id,
            'member_since' => $this->created_at?->toIso8601String(),
            'deactivated_at' => $this->status === User::STATUS_INACTIVE ? $this->deactivatedAt() : null,
            'last_seen_at' => $lastSeen ? Carbon::parse($lastSeen)->toIso8601String() : null,
        ];
    }

    /** The last time the status went to inactive; null when it happened outside the app, so there is no log. */
    private function deactivatedAt(): ?string
    {
        $log = $this->history->first(fn (UserChangeLog $log): bool => $log->field === 'status' && $log->new_value === User::STATUS_INACTIVE);

        return $log?->occurred_at->toIso8601String();
    }
}
