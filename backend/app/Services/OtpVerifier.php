<?php

namespace App\Services;

use App\Data\OtpVerification;
use App\Enums\OtpAttemptResult;
use App\Enums\OtpPurpose;
use App\Enums\OtpRequestStatus;
use App\Models\AuthenticatedSession;
use App\Models\OtpRequest;
use App\Models\User;
use App\Models\VisitorObservation;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

class OtpVerifier
{
    private const TRANSACTION_ATTEMPTS = 3;

    public function __construct(private OtpPrimitives $otp) {}

    public function verify(
        string $otpRequestId,
        string $code,
        ?string $ip,
        VisitorObservation $observation,
        ?Closure $whenAccepted = null,
    ): OtpVerification {
        $rateLimitKey = 'otp-verify:ip:'.($ip ?? 'unknown');
        $rateLimit = (int) config('passwordless.rate_limits.verify_per_ip.max_attempts');
        $rateLimited = RateLimiter::tooManyAttempts($rateLimitKey, $rateLimit);

        if (! $rateLimited) {
            RateLimiter::hit(
                $rateLimitKey,
                (int) config('passwordless.rate_limits.verify_per_ip.decay_seconds'),
            );
        }

        return DB::transaction(function () use (
            $otpRequestId,
            $code,
            $observation,
            $rateLimited,
            $whenAccepted,
        ): OtpVerification {
            $otpRequest = OtpRequest::query()
                ->with('user')
                ->where('purpose', OtpPurpose::Login)
                ->lockForUpdate()
                ->find($otpRequestId);

            if ($otpRequest === null) {
                return new OtpVerification(
                    $rateLimited ? OtpAttemptResult::RateLimited : OtpAttemptResult::InvalidCode,
                );
            }

            if ($rateLimited) {
                return $this->record($otpRequest, $observation, OtpAttemptResult::RateLimited);
            }

            if ($otpRequest->status === OtpRequestStatus::Used) {
                $matchesCode = $otpRequest->matchesCode($code);

                return $this->record(
                    $otpRequest,
                    $observation,
                    $matchesCode
                        ? OtpAttemptResult::AlreadyUsed
                        : OtpAttemptResult::InvalidCode,
                    authenticatedUser: $matchesCode,
                );
            }

            if ($otpRequest->status === OtpRequestStatus::Superseded) {
                $matchesCode = $otpRequest->matchesCode($code);

                return $this->record(
                    $otpRequest,
                    $observation,
                    $matchesCode
                        ? OtpAttemptResult::Superseded
                        : OtpAttemptResult::InvalidCode,
                    authenticatedUser: $matchesCode,
                );
            }

            if ($this->otp->expire($otpRequest)) {
                return $this->record($otpRequest, $observation, OtpAttemptResult::Expired);
            }

            if ($otpRequest->status === OtpRequestStatus::Locked) {
                return $this->record($otpRequest, $observation, OtpAttemptResult::Locked);
            }

            // The user row is locked while the code is accepted: an administrator deactivating the account at the same
            // moment (which locks it too) either runs first, and the login is refused, or after, and ends this session.
            $user = User::query()->lockForUpdate()->find($otpRequest->user_id);
            if ($user?->status !== User::STATUS_ACTIVE) {
                $otpRequest->update(['status' => OtpRequestStatus::Locked]);

                return $this->record($otpRequest, $observation, OtpAttemptResult::Locked);
            }

            if ($otpRequest->matchesCode($code)) {
                $acceptedAt = now();
                $authenticatedSession = AuthenticatedSession::query()->create([
                    'user_id' => $otpRequest->user_id,
                    'authenticated_at' => $acceptedAt,
                    'last_seen_at' => $acceptedAt,
                ]);
                $this->otp->accept($otpRequest, $acceptedAt);
                // Work the login depends on runs here: if it fails, the code is not spent and can be tried again.
                if ($whenAccepted !== null) {
                    $whenAccepted();
                }

                return $this->record(
                    $otpRequest,
                    $observation,
                    OtpAttemptResult::Accepted,
                    authenticatedUser: true,
                    authenticatedSession: $authenticatedSession,
                );
            }

            $supersededRequest = $this->matchingSupersededRequest($otpRequest, $code);
            if ($supersededRequest !== null) {
                return $this->record(
                    $otpRequest,
                    $observation,
                    OtpAttemptResult::Superseded,
                    matchedOtpRequest: $supersededRequest,
                    authenticatedUser: true,
                );
            }

            $result = $this->otp->fail($otpRequest, (int) config('passwordless.otp.max_verification_attempts'));

            return $this->record($otpRequest, $observation, $result);
        }, self::TRANSACTION_ATTEMPTS);
    }

    private function matchingSupersededRequest(OtpRequest $currentRequest, string $code): ?OtpRequest
    {
        return OtpRequest::query()
            ->where('user_id', $currentRequest->user_id)
            ->where('purpose', OtpPurpose::Login)
            ->where('status', OtpRequestStatus::Superseded->value)
            ->latest('created_at')
            ->limit((int) config('passwordless.otp.superseded_code_lookup_limit'))
            ->get()
            ->first(fn (OtpRequest $request): bool => $request->matchesCode($code));
    }

    private function record(
        OtpRequest $otpRequest,
        VisitorObservation $observation,
        OtpAttemptResult $result,
        ?OtpRequest $matchedOtpRequest = null,
        bool $authenticatedUser = false,
        ?AuthenticatedSession $authenticatedSession = null,
    ): OtpVerification {
        $this->otp->record($otpRequest, $observation, $result, $matchedOtpRequest, $authenticatedUser);

        return new OtpVerification(
            $result,
            $authenticatedUser ? $otpRequest->user : null,
            $authenticatedSession,
        );
    }
}
