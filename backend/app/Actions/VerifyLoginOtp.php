<?php

namespace App\Actions;

use App\Data\OtpVerification;
use App\Models\VisitorObservation;
use App\Services\ApplicantSessions;
use App\Services\AuthenticatedSessionManager;
use App\Services\OtpVerifier;
use Illuminate\Http\Request;

class VerifyLoginOtp
{
    public function __construct(
        private readonly OtpVerifier $verifier,
        private readonly AuthenticatedSessionManager $sessions,
        private readonly ApplicantSessions $applicantSessions,
    ) {}

    public function handle(
        string $otpRequestId,
        string $code,
        ?string $ip,
        VisitorObservation $observation,
        Request $request,
    ): OtpVerification {
        // A candidate session in this browser ends with the accepted code, in the same transaction: if ending it
        // fails, the code stays valid and no member session starts beside an active candidate session.
        $verification = $this->verifier->verify(
            $otpRequestId,
            $code,
            $ip,
            $observation,
            fn () => $this->applicantSessions->revoke($request, 'member_login'),
        );

        if ($verification->accepted()) {
            $this->sessions->establish(
                $request,
                $verification->user,
                $verification->authenticatedSession,
            );
        }

        return $verification;
    }
}
