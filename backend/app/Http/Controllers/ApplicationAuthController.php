<?php

namespace App\Http\Controllers;

use App\Enums\ApplicantStatus;
use App\Exceptions\MissingVisitorObservationException;
use App\Exceptions\RateLimitExceededException;
use App\Models\Applicant;
use App\Models\User;
use App\Models\VisitorObservation;
use App\Services\ApplicantLifecycle;
use App\Services\ApplicantSessions;
use App\Services\ApplicationAvailability;
use App\Services\ApplicationData;
use App\Services\ApplicationOtp;
use App\Services\ApplicationRateLimiter;
use App\Services\ApplicationTerms;
use App\Services\AuthenticatedSessionManager;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ApplicationAuthController extends Controller
{
    public function start(Request $request, ApplicantLifecycle $lifecycle, ApplicationRateLimiter $limits, ApplicationTerms $terms, ApplicationAvailability $availability): Response
    {
        $limits->start($request->ip());
        $availability->ensure();
        $data = $request->validate([
            'email' => ['required', 'string', 'max:255', 'email:rfc'],
            'consents' => ['required', 'array'],
            ...self::DOCUMENT_SIGNAL_RULES,
        ]);
        $terms->validateAcceptance($data['consents'], ApplicationTerms::ENTRY_CONSENTS);
        // Each start without OTP proof abandons the previous unverified application and creates a
        // new one; its entry acceptances and document signals are stored right away. A confirmed
        // (draft) application is resumed untouched: without the code, anyone who knows the e-mail
        // could write to it. verify() records what the owner accepted and read.
        $lifecycle->restart($data['email'], fn (Applicant $attempt) => $terms->record(
            $attempt, ApplicationTerms::ENTRY_CONSENTS, $data['opened_documents'] ?? [], $data['scrolled_documents'] ?? null,
        ));

        return response()->noContent();
    }

    private const DOCUMENT_SIGNAL_RULES = [
        'opened_documents' => ['sometimes', 'array:personal_data,community'],
        'opened_documents.*' => ['string', 'max:64'],
        'scrolled_documents' => ['sometimes', 'array:personal_data,community'],
        'scrolled_documents.*' => ['integer', 'min:0', 'max:100'],
    ];

    public function issue(Request $request, ApplicationOtp $otp, ApplicationRateLimiter $limits, ApplicationTerms $terms, ApplicationAvailability $availability, ApplicantLifecycle $lifecycle): Response
    {
        try {
            $limits->request($request->ip());
            $availability->ensure();
            $data = $request->validate([
                'email' => ['required', 'string', 'max:255', 'email:rfc'],
                'turnstile_token' => ['required', 'string', 'max:2048'],
                'consents' => ['required', 'array'],
            ]);
            $terms->validateAcceptance($data['consents'], ApplicationTerms::ENTRY_CONSENTS);
            $challenge = $otp->issue($data['email'], $data['turnstile_token'], $request->ip(), $this->observation($request));
        } catch (RateLimitExceededException $exception) {
            // Any limit (IP, e-mail, daily or mail budget) closes the unverified application.
            $email = $request->input('email');
            if (is_string($email) && strlen($email) <= 255 && filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $lifecycle->markRateLimited($email);
            }
            throw $exception;
        }

        return response()->json([
            'otp_request_id' => $challenge->id,
            'expires_at' => $challenge->expires_at->toIso8601String(),
        ], 202);
    }

    public function verify(Request $request, ApplicationOtp $otp, ApplicationRateLimiter $limits, ApplicantSessions $sessions, AuthenticatedSessionManager $members, ApplicationTerms $terms, ApplicationAvailability $availability): Response
    {
        $limits->verify($request->ip());
        if ($request->bearerToken() !== null) {
            throw new HttpException(401, 'Sessão segura necessária.');
        }
        $data = $request->validate([
            'otp_request_id' => ['required', 'uuid'],
            'code' => ['required', 'digits:'.config('passwordless.otp.digits')],
            'consents' => ['required', 'array'],
            ...self::DOCUMENT_SIGNAL_RULES,
        ]);

        $terms->validateAcceptance($data['consents'], ApplicationTerms::ENTRY_CONSENTS);
        $openedDocuments = $data['opened_documents'] ?? [];
        $scrolledDocuments = $data['scrolled_documents'] ?? null;
        $token = null;
        $subject = $otp->verify($data['otp_request_id'], (string) $data['code'], $request->ip(), $this->observation($request),
            function (Applicant|User $subject) use ($request, $sessions, $terms, $openedDocuments, $scrolledDocuments, &$token): void {
                if ($subject instanceof Applicant && $subject->status === ApplicantStatus::Draft) {
                    $terms->record($subject, ApplicationTerms::ENTRY_CONSENTS, $openedDocuments, $scrolledDocuments);
                }
                $token = $subject instanceof Applicant ? $sessions->issue($subject, $request) : null;
            });
        if ($subject === null) {
            return response()->json(['message' => 'Código inválido ou expirado.'], 422);
        }
        $sessions->revoke($request, 'replaced');
        if ($subject instanceof User) {
            // The code proved the e-mail: only now may an inactive account be told apart, so the candidate
            // knows to ask for reactivation instead of hitting a login that refuses them.
            $response = $subject->status === User::STATUS_ACTIVE
                ? response()->json(['status' => 'member', 'next' => 'login'])
                : response()->json(['status' => 'inactive_member', 'whatsapp_url' => $availability->whatsapp()]);
            $response->headers->setCookie($sessions->cookie('', true));

            return $response;
        }

        if (Auth::guard('web')->check()) {
            $members->logout($request);
        } else {
            $request->session()->regenerate(true);
            $request->session()->regenerateToken();
        }
        Cookie::unqueue(ApplicantSessions::COOKIE, config('session.path', '/'));
        $response = response()->json(['status' => $subject->status->value]);
        $response->headers->setCookie($sessions->cookie($token));

        return $response;
    }

    public function session(Request $request, ApplicationAvailability $availability, ApplicationData $data, ApplicationTerms $terms): Response
    {
        $applicant = $request->attributes->get('applicant');
        // The scrum master contact stays available to any candidate session, decided ones included.
        if (in_array($applicant->status, [ApplicantStatus::Approved, ApplicantStatus::Rejected], true)) {
            return response()->json([
                'status' => $applicant->status->value,
                'whatsapp_url' => filled(config('applications.support_whatsapp')) ? $availability->whatsapp() : null,
            ]);
        }

        $availability->ensure();

        return response()->json([
            // Sent back on every change: the cookie is shared by all tabs, so it shows which application each tab holds.
            'id' => $applicant->id,
            'status' => $applicant->status->value,
            'current_step' => $applicant->current_step,
            'revision' => $applicant->revision,
            'fields' => $data->fields($applicant),
            // Calculated on every access: on turning 18 the candidate continues from the birth date step.
            'minor' => $data->isMinor($applicant),
            'terms_version' => $terms->versionFor('gay'), // version of the final-step statements
            'consents' => $applicant->consents()->get(['consent_key', 'version', 'accepted_at', 'document_version', 'document_opened', 'document_max_scroll_percent']),

            'whatsapp_url' => $availability->whatsapp(),
        ]);
    }

    public function logout(Request $request, ApplicantSessions $sessions): Response
    {
        $sessions->revoke($request, 'logout');
        $response = response()->noContent();
        $response->headers->setCookie($sessions->cookie('', true));

        return $response;
    }

    private function observation(Request $request): VisitorObservation
    {
        $observation = $request->attributes->get('visitor_observation');
        if (! $observation instanceof VisitorObservation) {
            throw new MissingVisitorObservationException;
        }

        return $observation;
    }
}
