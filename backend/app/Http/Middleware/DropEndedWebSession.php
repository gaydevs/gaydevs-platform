<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Services\AuthenticatedSessionManager;
use Closure;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * The single entry rule for web sessions, for every API route: a session whose authentication record has ended
 * (deactivation, logout, expiry) is dropped before the controller runs, even if the account was reactivated meanwhile.
 * Public routes then see an anonymous visitor; routes behind `auth` answer 401.
 *
 * Belongs in the `api` group after Sanctum has started the session, after ExpireAuthenticatedSessions (so a session
 * expiring now is dropped now) and inside TrackVisitor (so the rejected request is still recorded).
 * An inactive account is left to EnsureUserIsActive, which answers 403 and ends all of its sessions.
 */
class DropEndedWebSession
{
    public function __construct(private readonly AuthenticatedSessionManager $sessions) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->hasSession() ? Auth::guard('web')->user() : null;

        if ($user instanceof User && $this->sessions->wasEnded($request, $user)
            && User::query()->whereKey($user->getKey())->value('status') === User::STATUS_ACTIVE) {
            $this->sessions->dropWebSession($request);

            // `auth` has already run on protected routes, so the rejection happens here.
            if ($this->requiresAuthentication($request)) {
                throw new AuthenticationException;
            }
        }

        return $next($request);
    }

    private function requiresAuthentication(Request $request): bool
    {
        return collect($request->route()?->gatherMiddleware())->contains(
            fn (mixed $middleware): bool => is_string($middleware) && ($middleware === 'auth' || str_starts_with($middleware, 'auth:')),
        );
    }
}
