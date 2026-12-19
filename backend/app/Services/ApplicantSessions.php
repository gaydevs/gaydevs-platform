<?php

namespace App\Services;

use App\Enums\ApplicantStatus;
use App\Models\Applicant;
use App\Support\RequestCorrelation;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cookie as Cookies;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ApplicantSessions
{
    public const COOKIE = 'gdev_applicant';

    // Request attribute with the candidate session id; TrackVisitor links the request observation to it.
    public const ATTRIBUTE = 'applicant_session_id';

    // Invoked inside the OTP verification transaction and email lock.
    public function issue(Applicant $applicant, ?Request $request = null): string
    {
        if (! in_array($applicant->status, [ApplicantStatus::Draft, ApplicantStatus::Pending], true)) {
            throw new ConflictHttpException('Candidatura indisponível.');
        }
        $token = bin2hex(random_bytes(32));
        // One active session per application: the previous one ends as "replaced" and stays as history.
        $this->end(DB::table('applicant_sessions')->where('applicant_id', $applicant->id), 'replaced');
        $id = DB::table('applicant_sessions')->insertGetId([
            'applicant_id' => $applicant->id,
            'token_hash' => $this->hash($token),
            'verified_at' => now(),
            'last_seen_at' => now(),
            'expires_at' => now()->addDays($this->absoluteDays()),
        ]);
        $request?->attributes->set(self::ATTRIBUTE, $id);

        return $token;
    }

    // Why the last current() call found no session (for diagnostics; never the token itself).
    public ?string $rejection = null;

    public ?string $rejectedApplicantId = null;

    public function current(Request $request): ?Applicant
    {
        $this->rejection = null;
        $this->rejectedApplicantId = null;
        $hash = $this->requestHash($request);
        if ($hash === null) {
            $this->rejection = 'missing_cookie';

            return null;
        }

        return DB::transaction(function () use ($hash, $request): ?Applicant {
            $session = DB::table('applicant_sessions')->where('token_hash', $hash)->lockForUpdate()->first();
            if ($session === null) {
                $this->rejection = 'unknown_token';

                return null;
            }
            $this->rejectedApplicantId = $session->applicant_id;
            if ($session->ended_at !== null) {
                $this->rejection = 'ended_'.$session->end_reason;

                return null;
            }
            $expired = match (true) {
                $session->expires_at <= now()->toDateTimeString() => 'expired',
                $session->verified_at <= now()->subDays($this->absoluteDays())->toDateTimeString() => 'absolute_limit',
                $session->last_seen_at <= now()->subDays($this->idleDays())->toDateTimeString() => 'idle_limit',
                default => null,
            };
            if ($expired !== null) {
                $this->rejection = $expired;
                $this->end(DB::table('applicant_sessions')->where('token_hash', $hash), $expired);

                return null;
            }
            $applicant = Applicant::query()->find($session->applicant_id);
            if ($applicant === null || $applicant->email_verified_at === null || $applicant->status === ApplicantStatus::Unverified) {
                $this->rejection = 'applicant_not_verified';

                return null;
            }
            $this->rejectedApplicantId = null;
            DB::table('applicant_sessions')->where('token_hash', $hash)->update(['last_seen_at' => now()]);
            $request->attributes->set(self::ATTRIBUTE, $session->id);

            return $applicant;
        }, 3);
    }

    // Recheck token inside the write transaction, not only in route middleware.
    public function assertCurrent(Request $request, Applicant $applicant): void
    {
        $hash = $this->requestHash($request);
        $session = $hash ? DB::table('applicant_sessions')->where('applicant_id', $applicant->id)
            ->where('token_hash', $hash)->whereNull('ended_at')->lockForUpdate()->first() : null;
        if ($session === null || $session->expires_at <= now()->toDateTimeString()
            || $session->verified_at <= now()->subDays($this->absoluteDays())->toDateTimeString()
            || $session->last_seen_at <= now()->subDays($this->idleDays())->toDateTimeString()) {
            $this->logRejection($request, $session === null ? 'write_session_mismatch' : 'write_session_expired', $applicant->id);

            throw new HttpException(401, 'Sessão de candidato necessária.');
        }
    }

    // Ends (never deletes) the session of the request's cookie, recording why.
    public function revoke(Request $request, string $reason): void
    {
        if ($hash = $this->requestHash($request)) {
            $active = DB::table('applicant_sessions')->where('token_hash', $hash)->whereNull('ended_at')->value('id');
            // The request that ends the session is also part of its history, unless it already issued a new
            // session (another application verified in this browser): the request belongs to the new one.
            if ($active !== null && ! $request->attributes->has(self::ATTRIBUTE)) {
                $request->attributes->set(self::ATTRIBUTE, $active);
            }
            $this->end(DB::table('applicant_sessions')->where('token_hash', $hash), $reason);
        }
    }

    public function clear(Request $request, string $reason): void
    {
        $this->revoke($request, $reason);
        $this->forgetCookie();
    }

    public function forgetCookie(): void
    {
        Cookies::queue($this->cookie('', true));
    }

    private function end(Builder $sessions, string $reason): void
    {
        $sessions->whereNull('ended_at')->update(['ended_at' => now(), 'end_reason' => $reason]);
    }

    public function cookie(string $token, bool $expired = false): Cookie
    {
        return Cookie::create(
            self::COOKIE,
            $token,
            $expired ? now()->subDay() : now()->addDays($this->absoluteDays()),
            config('session.path', '/'),
            config('session.domain'),
            (bool) config('applications.session.secure', true),
            true,
            false,
            Cookie::SAMESITE_LAX,
        );
    }

    /**
     * Records a refused candidate session in the "applications" log (production too, kept LOG_APPLICATIONS_DAYS).
     * Only the reason, route, request id and the internal applicant id when known: no e-mail, IP or token.
     */
    public function logRejection(Request $request, string $reason, ?string $applicantId = null): void
    {
        Log::channel('applications')->warning('applications.session_rejected', [
            'reason' => $reason,
            'method' => $request->method(),
            'path' => $request->path(),
            'request_id' => RequestCorrelation::id($request),
            'applicant_id' => $applicantId,
        ]);
    }

    private function requestHash(Request $request): ?string
    {
        $token = $request->cookie(self::COOKIE);

        return is_string($token) && preg_match('/^[a-f0-9]{64}$/D', $token) ? $this->hash($token) : null;
    }

    private function hash(string $token): string
    {
        return hash('sha256', $token);
    }

    private function idleDays(): int
    {
        return max(1, (int) config('applications.session.idle_days'));
    }

    private function absoluteDays(): int
    {
        return max(1, (int) config('applications.session.absolute_days'));
    }
}
