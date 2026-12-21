<?php

namespace App\Services;

use App\Models\AuthenticatedSession;
use App\Models\User;
use App\Models\VisitorObservation;
use Closure;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

class AuthenticatedSessionManager
{
    public function establish(Request $request, User $user, AuthenticatedSession $authenticatedSession): void
    {
        // The candidate session was already ended with the accepted code (VerifyLoginOtp); only its cookie goes here.
        app(ApplicantSessions::class)->forgetCookie();
        Auth::guard('web')->login($user);
        $request->session()->regenerate();
        $request->session()->put(AuthenticatedSession::SESSION_KEY, $authenticatedSession->id);
    }

    public function expireStale(): int
    {
        $expiredAt = now();

        return AuthenticatedSession::query()
            ->whereNull('ended_at')
            ->where('last_seen_at', '<', $expiredAt->copy()->subMinutes(
                (int) config('session.lifetime'),
            ))
            ->update([
                'ended_at' => $expiredAt,
                'end_reason' => 'expired',
                'updated_at' => $expiredAt,
            ]);
    }

    public function logout(Request $request): void
    {
        $this->ensureStateful($request);

        $authenticatedSession = $this->current($request);
        $this->attributeObservation($request, authenticatedSession: $authenticatedSession);
        $authenticatedSession?->update([
            'ended_at' => now(),
            'end_reason' => 'logout',
        ]);

        $this->clearApplicantThenInvalidate($request, 'member_logout');
    }

    public function logoutAll(Request $request): void
    {
        $this->ensureStateful($request);

        $user = $request->user();
        if (! $user instanceof User) {
            return;
        }

        $authenticatedSession = $this->current($request);
        $this->attributeObservation($request, authenticatedSession: $authenticatedSession);
        $this->endAllWebSessions($user, 'logout_all');

        $this->clearApplicantThenInvalidate($request, 'member_logout_all');
    }

    public function terminateForInactiveUser(Request $request, User $user): void
    {
        $authenticatedSession = $this->current($request);
        $this->attributeObservation($request, authenticatedSession: $authenticatedSession);
        // The request saw the account inactive, but an administrator may have reactivated it, and the member signed
        // in again, before this runs: the sweep only goes ahead while the account is still inactive (row locked, like
        // the deactivation), so it never ends the sessions of a later sign-in.
        DB::transaction(function () use ($user): void {
            $status = User::query()->whereKey($user->getKey())->lockForUpdate()->value('status');
            if ($status !== User::STATUS_ACTIVE) {
                $this->endAllWebSessions($user, 'user_not_active');
            }
        });

        if ($request->hasSession()) {
            $this->invalidateWebSession($request);
        } else {
            Auth::forgetGuards();
        }
    }

    /**
     * Whether the authentication record this web session was established with has ended (an administrator
     * deactivated the account, the user signed out, it expired). A session established late, after that sweep,
     * is then dead even if the account was reactivated meanwhile: reactivation never restores sessions.
     * A web session without a record (tokens, tests) is not judged here.
     */
    public function wasEnded(Request $request, User $user): bool
    {
        if (! $request->hasSession()) {
            return false;
        }
        $id = $request->session()->get(AuthenticatedSession::SESSION_KEY);
        if ($id === null) {
            return false;
        }
        if (! is_int($id) && ! ctype_digit((string) $id)) {
            return true;
        }

        return ! AuthenticatedSession::query()->whereKey((int) $id)->where('user_id', $user->getKey())->whereNull('ended_at')->exists();
    }

    /**
     * Re-checks, inside a write transaction, that the session or token that authorized the request is still the
     * same valid credential. An account deactivated and reactivated after the route guards ran has had it ended.
     *
     * @return Closure(User): bool
     */
    public function credentialCheck(Request $request): Closure
    {
        $sessionId = $request->hasSession() ? $request->session()->get(AuthenticatedSession::SESSION_KEY) : null;
        $token = $request->user()?->currentAccessToken();
        $tokenId = $token instanceof PersonalAccessToken && $token->exists ? $token->getKey() : null;

        return function (User $author) use ($sessionId, $tokenId): bool {
            if ($tokenId !== null) {
                return PersonalAccessToken::query()->whereKey($tokenId)->where('tokenable_id', $author->getKey())
                    ->where(fn ($query) => $query->whereNull('expires_at')->orWhere('expires_at', '>', now()))->exists();
            }
            if ($sessionId === null) {
                return true; // no durable record (tests, legacy sessions): nothing more to judge here
            }

            return AuthenticatedSession::query()->whereKey((int) $sessionId)->where('user_id', $author->getKey())
                ->whereNull('ended_at')->exists();
        };
    }

    /**
     * The single write rule for administrator actions: locks the acting user's row and requires an active
     * administrator whose credential (see credentialCheck) is still valid. Call it inside the write transaction.
     */
    public function lockActiveAdmin(User $user, ?Closure $credentialValid = null, string $message = ''): User
    {
        $actor = User::query()->lockForUpdate()->find($user->getKey());
        if (! $actor?->isActiveAdmin() || ($credentialValid !== null && ! $credentialValid($actor))) {
            throw new AccessDeniedHttpException($message);
        }

        return $actor;
    }

    /**
     * Same rule for a member's own write: locks the acting user's row and requires an active account whose
     * credential is still valid. Call it inside the write transaction, after the locks the write itself needs
     * and before its first plain read, which is what fixes the MySQL snapshot.
     */
    public function lockActiveUser(User $user, Closure $credentialValid): User
    {
        $actor = User::query()->lockForUpdate()->find($user->getKey());
        if ($actor?->status !== User::STATUS_ACTIVE || ! $credentialValid($actor)) {
            throw new AccessDeniedHttpException;
        }

        return $actor;
    }

    /** Drops only this request's web session, leaving the user's other sessions alone. */
    public function dropWebSession(Request $request): void
    {
        $this->invalidateWebSession($request);
    }

    /** Ends every web session of the user, e.g. after an administrator deactivates the account. */
    public function endSessionsFor(User $user, string $reason): void
    {
        $this->endAllWebSessions($user, $reason);
        // Personal access tokens are only refused while the account is inactive; expiring them is what keeps
        // reactivation from bringing back an access that was issued before. They are not deleted: request history
        // (visitor_observations) points at them, and a request in flight may still attribute itself to one.
        $user->tokens()->where(fn ($query) => $query->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->update(['expires_at' => now()]);
    }

    private function endAllWebSessions(User $user, string $reason): void
    {
        $endedAt = now();

        DB::transaction(function () use ($user, $reason, $endedAt): void {
            AuthenticatedSession::query()
                ->where('user_id', $user->id)
                ->whereNull('ended_at')
                ->update([
                    'ended_at' => $endedAt,
                    'end_reason' => $reason,
                    'updated_at' => $endedAt,
                ]);

            DB::table((string) config('session.table', 'sessions'))
                ->where('user_id', $user->id)
                ->delete();
        });
    }

    private function current(Request $request): ?AuthenticatedSession
    {
        if (! $request->hasSession()) {
            return null;
        }

        $id = $request->session()->get(AuthenticatedSession::SESSION_KEY);
        if (! is_int($id) && ! ctype_digit((string) $id)) {
            return null;
        }

        return AuthenticatedSession::query()
            ->whereKey((int) $id)
            ->where('user_id', $request->user()?->getAuthIdentifier())
            ->whereNull('ended_at')
            ->first();
    }

    // The member is signed out even if ending the candidate session fails; that failure still fails the request.
    private function clearApplicantThenInvalidate(Request $request, string $reason): void
    {
        try {
            app(ApplicantSessions::class)->clear($request, $reason);
        } finally {
            $this->invalidateWebSession($request);
        }
    }

    private function invalidateWebSession(Request $request): void
    {
        Auth::guard('web')->logout();

        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        Auth::forgetGuards();
    }

    private function ensureStateful(Request $request): void
    {
        if (! $request->hasSession()
            || $request->user()?->currentAccessToken() instanceof PersonalAccessToken) {
            throw new AuthenticationException;
        }
    }

    private function attributeObservation(
        Request $request,
        ?AuthenticatedSession $authenticatedSession = null,
    ): void {
        $observation = $request->attributes->get('visitor_observation');
        if (! $observation instanceof VisitorObservation) {
            return;
        }

        if ($authenticatedSession !== null) {
            $observation->authenticatedSession()->associate($authenticatedSession);
        }
        $observation->save();
    }
}
