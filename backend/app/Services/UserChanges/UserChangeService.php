<?php

namespace App\Services\UserChanges;

use App\Enums\MemberType;
use App\Models\User;
use App\Models\UserChangeLog;
use App\Services\AuthenticatedSessionManager;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Applies edits to a user and logs each changed field in the same transaction:
 * if the log cannot be written, the user does not change.
 */
class UserChangeService
{
    public function __construct(
        private readonly EditableUserFields $fields,
        private readonly AuthenticatedSessionManager $sessions,
    ) {}

    /**
     * @param  array<string, mixed>  $changes  field name => new value (already validated against the field rules)
     * @return array{user: User, changed: bool, replayed: bool}
     */
    public function apply(User $target, User $actor, array $changes, int $expectedVersion, string $eventKey, ?string $reason = null, ?Closure $credentialValid = null): array
    {
        return DB::transaction(function () use ($target, $actor, $changes, $expectedVersion, $eventKey, $reason, $credentialValid): array {
            // Lock order is fixed (active admins by id, then the target) so concurrent changes cannot deadlock.
            $admins = User::query()->where('status', User::STATUS_ACTIVE)->where('member_type', MemberType::ADMIN)
                ->orderBy('id')->lockForUpdate()->get(['id']);
            $locked = User::query()->lockForUpdate()->findOrFail($target->getKey());
            $author = User::query()->find($actor->getKey());
            if ($author?->status !== User::STATUS_ACTIVE || $author->member_type !== MemberType::ADMIN
                || ! $admins->contains('id', $author->id)) {
                throw new AccessDeniedHttpException;
            }
            // The credential that authorized the request must still be the same one: an account deactivated and
            // reactivated since the route guards ran has its session/token ended, and this request dies with it.
            if ($credentialValid !== null && ! $credentialValid($author)) {
                throw new AccessDeniedHttpException;
            }

            // The same request sent again: answer with the current state and write nothing.
            if (UserChangeLog::query()->where('user_id', $locked->id)->where('event_key', $eventKey)->exists()) {
                return ['user' => $locked, 'changed' => false, 'replayed' => true];
            }

            if ($locked->row_version !== $expectedVersion) {
                throw new ConflictHttpException('O usuário foi alterado por outra pessoa. Atualize a página.');
            }

            $diff = [];
            foreach ($changes as $name => $new) {
                $field = $this->fields->get($name);
                $old = $field->read($locked);
                if ($old !== $new) {
                    $field->authorize($author, $locked, $new);
                    $diff[$name] = ['field' => $field, 'old' => $old, 'new' => $new];
                }
            }
            if ($diff === []) {
                return ['user' => $locked, 'changed' => false, 'replayed' => false];
            }

            foreach ($diff as $item) {
                $item['field']->write($locked, $item['new']);
            }
            $locked->row_version = $locked->row_version + 1;
            $locked->save();

            $operationId = (string) Str::uuid7();
            $occurredAt = now();
            foreach ($diff as $name => $item) {
                UserChangeLog::query()->create([
                    'operation_id' => $operationId, 'event_key' => $eventKey,
                    'user_id' => $locked->id, 'actor_user_id' => $author->id,
                    'field' => $name, 'old_value' => $item['old'], 'new_value' => $item['new'],
                    'reason' => $reason, 'occurred_at' => $occurredAt,
                ]);
            }

            if (isset($diff['status']) && $diff['status']['new'] === User::STATUS_INACTIVE) {
                $this->sessions->endSessionsFor($locked, 'user_deactivated');
            }

            return ['user' => $locked->refresh(), 'changed' => true, 'replayed' => false];
        }, 3);
    }
}
