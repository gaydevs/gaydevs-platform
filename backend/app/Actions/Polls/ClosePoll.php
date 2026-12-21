<?php

namespace App\Actions\Polls;

use App\Models\Poll;
use App\Models\User;
use App\Services\AuthenticatedSessionManager;
use Closure;
use Illuminate\Database\DatabaseManager;

class ClosePoll
{
    public function __construct(
        private readonly DatabaseManager $database,
        private readonly AuthenticatedSessionManager $sessions,
    ) {}

    public function handle(Poll $poll, User $user, ?Closure $credentialValid = null): Poll
    {
        return $this->database->transaction(function () use ($poll, $user, $credentialValid): Poll {
            $lockedPoll = Poll::query()->whereKey($poll->id)->lockForUpdate()->firstOrFail();
            if ($credentialValid !== null) {
                $this->sessions->lockActiveAdmin($user, $credentialValid);
            }
            if (! $lockedPoll->closed_at) {
                $lockedPoll->update([
                    'closed_at' => now(),
                    'closed_by_user_id' => $user->id,
                ]);
            }

            return $lockedPoll->fresh(['creator', 'closedBy', 'options.creator']);
        });
    }
}
