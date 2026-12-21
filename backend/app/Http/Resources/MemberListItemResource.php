<?php

namespace App\Http\Resources;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/**
 * A member in the administrative list: the summary plus the last time they were seen, which
 * the list query loads in one aggregate (`withMax`) instead of one query per member.
 *
 * @mixin User
 */
class MemberListItemResource extends MemberSummaryResource
{
    public function toArray(Request $request): array
    {
        $lastSeen = $this->getAttribute('authenticated_sessions_max_last_seen_at');

        return [
            ...parent::toArray($request),
            'last_seen_at' => $lastSeen ? Carbon::parse($lastSeen)->toIso8601String() : null,
        ];
    }
}
