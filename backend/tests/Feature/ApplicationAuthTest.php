<?php

use App\Enums\ApplicantStatus;
use App\Enums\OtpPurpose;
use App\Enums\OtpRequestStatus;
use App\Exceptions\RateLimitExceededException;
use App\Mail\ApplicationOtpMail;
use App\Models\Applicant;
use App\Models\AuthenticatedSession;
use App\Models\OtpRequest;
use App\Models\TermsDocumentVersion;
use App\Models\User;
use App\Models\VisitorObservation;
use App\Services\ApplicantSessions;
use App\Services\ApplicationRateLimiter;
use App\Services\ApplicationTerms;
use App\Services\EmailRateLimiter;
use App\Services\EmailSender;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Monolog\Handler\TestHandler;

uses(RefreshDatabase::class);

beforeEach(function () {
    config([
        'mail.from.address' => 'admin@example.test',
        'app.frontend_url' => 'http://localhost:5173/gaydevs/platform',
        'applications.support_whatsapp' => '5511999999999',
        'applications.turnstile' => ['sitekey' => 'test', 'secret' => 'test', 'hostname' => 'localhost', 'action' => 'application_otp'],
        'session.driver' => 'database',
    ]);
    app('session')->forgetDrivers();
    Mail::fake();
    Http::preventStrayRequests();
    Http::fake(['https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response([
        'success' => true, 'hostname' => 'localhost', 'action' => 'application_otp',
    ])]);
    $this->withCredentials()->withHeaders(['Origin' => 'http://127.0.0.1:5173', 'Referer' => 'http://127.0.0.1:5173/gaydevs/platform/']);
});

function applicationEntryConsents(): array
{
    return ['personal_data' => app(ApplicationTerms::class)->versionFor('personal_data'), 'community' => app(ApplicationTerms::class)->versionFor('community')];
}

function requestApplicationCode($test, string $email): array
{
    $response = $test->postJson('/applications/otp', ['email' => $email, 'turnstile_token' => 'test-token', 'consents' => applicationEntryConsents()])->assertAccepted();

    return [$response->json('otp_request_id'), Mail::sent(ApplicationOtpMail::class)->last()->code];
}

function verifyApplicationCode($test, array $challenge, array $signals = [])
{
    return $test->postJson('/applications/verify', ['otp_request_id' => $challenge[0], 'code' => $challenge[1], 'consents' => applicationEntryConsents(), ...$signals]);
}

test('the application code e-mail shows the code in the subject', function () {
    [, $code] = requestApplicationCode($this, 'subject@example.test');
    expect(Mail::sent(ApplicationOtpMail::class)->last()->envelope()->subject)->toBe("Seu código de candidatura gaydevs: {$code}");
});

test('starting saves an unverified email and its consents before turnstile without issuing an OTP', function () {
    $payload = ['email' => 'candidate@example.test', 'consents' => applicationEntryConsents()];
    $this->postJson('/applications/start', $payload)->assertNoContent();
    expect(Applicant::count())->toBe(1)
        ->and(Applicant::sole()->status)->toBe(ApplicantStatus::Unverified)
        ->and(Applicant::sole()->consents()->pluck('version', 'consent_key')->all())->toEqual(applicationEntryConsents())
        ->and(OtpRequest::count())->toBe(0);
    Mail::assertNothingSent();
    Http::assertNothingSent();
});

test('restarting without OTP proof abandons the previous applicant and creates a new one with new consents', function () {
    $email = 'restart@example.test';
    $this->postJson('/applications/start', ['email' => $email, 'consents' => applicationEntryConsents(), 'opened_documents' => applicationEntryConsents(), 'scrolled_documents' => ['personal_data' => 40]])->assertNoContent();
    $first = Applicant::sole();
    $oldChallenge = requestApplicationCode($this, $email);
    $this->travel(2)->minutes();

    $this->postJson('/applications/start', ['email' => $email, 'consents' => applicationEntryConsents()])->assertNoContent();
    $second = Applicant::query()->whereKeyNot($first->id)->sole();
    expect($first->refresh()->status)->toBe(ApplicantStatus::Abandoned)
        ->and($first->events()->where('event_type', 'abandoned')->exists())->toBeTrue()
        ->and($second->status)->toBe(ApplicantStatus::Unverified)
        // The abandoned applicant keeps its own history; the new one has only the new acceptances.
        ->and($first->consents()->pluck('document_max_scroll_percent', 'consent_key')->all())->toEqual(['personal_data' => 40, 'community' => null])
        ->and($second->consents()->pluck('document_opened', 'consent_key')->all())->toEqual(['personal_data' => false, 'community' => false])
        ->and($second->consents()->where('accepted_at', '<=', $first->consents()->max('accepted_at'))->exists())->toBeFalse();

    // A code issued to the abandoned applicant cannot confirm anything.
    verifyApplicationCode($this, $oldChallenge)->assertStatus(422);
    expect($first->refresh()->status)->toBe(ApplicantStatus::Abandoned);

    verifyApplicationCode($this, requestApplicationCode($this, $email))->assertOk();
    expect($second->refresh()->status)->toBe(ApplicantStatus::Draft)
        ->and(Applicant::query()->where('email', $email)->count())->toBe(2);

    // Once confirmed, a new start resumes the same application instead of creating another one.
    $this->postJson('/applications/start', ['email' => $email, 'consents' => applicationEntryConsents()])->assertNoContent();
    expect(Applicant::query()->where('email', $email)->count())->toBe(2)
        ->and($second->refresh()->status)->toBe(ApplicantStatus::Draft);
});

test('if the acceptances of a restart cannot be recorded, the previous attempt stays and no new one is created', function () {
    $email = 'restart-fails@example.test';
    $this->postJson('/applications/start', ['email' => $email, 'consents' => applicationEntryConsents()])->assertNoContent();
    $first = Applicant::sole();
    app()->instance(ApplicationTerms::class, new class extends ApplicationTerms
    {
        public function record(Applicant $applicant, array $keys, ?array $openedDocuments = null, ?array $scrolledDocuments = null): void
        {
            throw new RuntimeException('consents unavailable');
        }
    });
    $this->withoutExceptionHandling();
    expect(fn () => $this->postJson('/applications/start', ['email' => $email, 'consents' => applicationEntryConsents()]))->toThrow(RuntimeException::class);
    expect(Applicant::sole()->id)->toBe($first->id)
        ->and($first->refresh()->status)->toBe(ApplicantStatus::Unverified)
        ->and($first->events()->where('event_type', 'abandoned')->exists())->toBeFalse();
});

test('misconfigured registration fails closed and never sends mail', function () {
    config(['applications.turnstile.secret' => null]);
    $this->postJson('/applications/otp', ['email' => 'a@example.test', 'turnstile_token' => 'token', 'consents' => applicationEntryConsents()])->assertServiceUnavailable();
    config(['applications.turnstile.secret' => 'test', 'applications.support_whatsapp' => null]);
    $this->postJson('/applications/otp', ['email' => 'a@example.test', 'turnstile_token' => 'token', 'consents' => applicationEntryConsents()])->assertServiceUnavailable();
    expect(Applicant::count())->toBe(0);
    Mail::assertNothingSent();
    Http::assertNothingSent();
});

test('turnstile rejects invalid action hostname and failures before creating records', function () {
    config(['applications.turnstile.hostname' => 'wrong.test']);
    $this->postJson('/applications/otp', ['email' => 'a@example.test', 'turnstile_token' => 'token', 'consents' => applicationEntryConsents()])->assertUnprocessable();
    expect(Applicant::count())->toBe(0)->and(OtpRequest::count())->toBe(0);
    Mail::assertNothingSent();
});

test('registration is stateful and member authentication is never granted', function () {
    $this->getJson('/applications/session')->assertUnauthorized();
    $challenge = requestApplicationCode($this, ' Candidate@Example.test ');
    $otp = OtpRequest::findOrFail($challenge[0]);
    expect($otp->purpose)->toBe(OtpPurpose::Registration)
        ->and($otp->applicant->status)->toBe(ApplicantStatus::Unverified)
        ->and($otp->email)->toBe('candidate@example.test');

    $response = verifyApplicationCode($this, $challenge)->assertOk()->assertExactJson(['status' => 'draft']);
    $cookie = $response->getCookie(ApplicantSessions::COOKIE);
    expect($cookie)->not->toBeNull()->and($cookie->isSecure())->toBeTrue()->and($cookie->isHttpOnly())->toBeTrue();
    expect($otp->refresh()->status)->toBe(OtpRequestStatus::Used)
        ->and($otp->attempts()->sole()->authenticated_user_id)->toBeNull()
        ->and(AuthenticatedSession::count())->toBe(0);
    $this->withCookie(ApplicantSessions::COOKIE, $cookie->getValue())
        ->getJson('/applications/session')->assertOk()->assertJsonPath('whatsapp_url', 'https://wa.me/5511999999999');
    $this->getJson('/auth/session')->assertUnauthorized();
    verifyApplicationCode($this, $challenge)->assertUnprocessable();
});

test('the applicant cookie is Secure by default and only the explicit setting drops it, keeping the session working', function () {
    $challenge = requestApplicationCode($this, 'cookie.default@example.test');
    $cookie = verifyApplicationCode($this, $challenge)->assertOk()->getCookie(ApplicantSessions::COOKIE);
    expect($cookie->isSecure())->toBeTrue();

    config(['applications.session.secure' => false]);
    $challenge = requestApplicationCode($this, 'cookie.http@example.test');
    $cookie = verifyApplicationCode($this, $challenge)->assertOk()->getCookie(ApplicantSessions::COOKIE);
    expect($cookie->isSecure())->toBeFalse()->and($cookie->isHttpOnly())->toBeTrue()->and($cookie->getSameSite())->toBe('lax');
    $this->withCookie(ApplicantSessions::COOKIE, $cookie->getValue())->getJson('/applications/session')->assertOk();
});

test('active inactive and unknown email challenges have the same public shape', function () {
    User::factory()->create(['email' => 'active@example.test']);
    User::factory()->inactive()->create(['email' => 'inactive@example.test']);
    foreach (['active@example.test', 'inactive@example.test', 'unknown@example.test'] as $email) {
        $challenge = requestApplicationCode($this, $email);
        $otp = OtpRequest::findOrFail($challenge[0]);
        if ($email !== 'unknown@example.test') {
            expect($otp->applicant_id)->toBeNull();
            // The shape before the code is the same; after it, only an inactive member is told apart.
            $verified = verifyApplicationCode($this, $challenge)->assertOk();
            $email === 'active@example.test'
                ? $verified->assertExactJson(['status' => 'member', 'next' => 'login'])
                : $verified->assertExactJson(['status' => 'inactive_member', 'whatsapp_url' => 'https://wa.me/5511999999999']);
        }
    }
    expect(Applicant::count())->toBe(1)->and(AuthenticatedSession::count())->toBe(0);
});

test('a wrong code for an inactive member does not reveal the account', function () {
    User::factory()->inactive()->create(['email' => 'inactive@example.test']);
    $challenge = requestApplicationCode($this, 'inactive@example.test');

    verifyApplicationCode($this, [$challenge[0], $challenge[1] === '000000' ? '000001' : '000000'])
        ->assertUnprocessable()->assertExactJson(['message' => 'Código inválido ou expirado.']);
});

test('registration verification refuses login OTP and locks after five wrong codes', function () {
    $login = OtpRequest::factory()->create();
    verifyApplicationCode($this, [$login->id, '123456'])->assertUnprocessable();
    expect($login->refresh()->status)->toBe(OtpRequestStatus::Pending);
    $challenge = requestApplicationCode($this, 'a@example.test');
    $wrong = $challenge[1] === '000000' ? '111111' : '000000';
    for ($i = 0; $i < 5; $i++) {
        verifyApplicationCode($this, [$challenge[0], $wrong])->assertUnprocessable();
    }
    verifyApplicationCode($this, $challenge)->assertUnprocessable();
    expect(OtpRequest::findOrFail($challenge[0])->status)->toBe(OtpRequestStatus::Locked);
});

test('resend supersedes only its email and purpose and consumes fresh turnstile', function () {
    $first = requestApplicationCode($this, 'a@example.test');
    $other = requestApplicationCode($this, 'b@example.test');
    $this->travel(61)->seconds();
    $next = requestApplicationCode($this, 'a@example.test');
    expect(OtpRequest::findOrFail($first[0])->status)->toBe(OtpRequestStatus::Superseded)
        ->and(OtpRequest::findOrFail($other[0])->status)->toBe(OtpRequestStatus::Pending);
    verifyApplicationCode($this, $first)->assertUnprocessable();
    verifyApplicationCode($this, $next)->assertOk();
    Http::assertSentCount(3);
});

test('rate limiter counts invalid inputs and turnstile requests before validation', function () {
    config(['applications.limits.ip_hour' => 2]);
    $this->postJson('/applications/otp', [])->assertUnprocessable();
    $this->postJson('/applications/otp', [])->assertUnprocessable();
    $this->postJson('/applications/otp', ['email' => 'a@example.test', 'turnstile_token' => 'token', 'consents' => applicationEntryConsents()])->assertTooManyRequests();
    Mail::assertNothingSent();
});

test('start and code request count apart per IP: a start does not spend the code requests', function () {
    config(['applications.limits.start_ip_hour' => 3, 'applications.limits.ip_hour' => 1]);
    foreach (['a', 'b', 'c'] as $name) {
        $this->postJson('/applications/start', ['email' => "{$name}@example.test", 'consents' => applicationEntryConsents()])->assertNoContent();
    }
    // The fourth start is over its own limit.
    $this->postJson('/applications/start', ['email' => 'd@example.test', 'consents' => applicationEntryConsents()])->assertTooManyRequests();
    // Three starts left the single code request of this IP untouched.
    requestApplicationCode($this, 'a@example.test');
    Mail::assertSentCount(1);
});

test('email cooldown and shared mail budget prevent extra sends', function () {
    config(['applications.limits.mail_day' => 1]);
    requestApplicationCode($this, 'a@example.test');
    $this->postJson('/applications/otp', ['email' => 'a@example.test', 'turnstile_token' => 'token', 'consents' => applicationEntryConsents()])->assertTooManyRequests();
    $this->postJson('/applications/otp', ['email' => 'b@example.test', 'turnstile_token' => 'token', 'consents' => applicationEntryConsents()])->assertTooManyRequests();
    Mail::assertSentCount(1);
    expect(Applicant::count())->toBe(1)
        ->and(Applicant::sole()->status)->toBe(ApplicantStatus::RateLimited);
});

test('a rate limited code request gets its own status and a later start creates a new applicant', function () {
    // The start has its own counter; the code request of this IP is refused.
    config(['applications.limits.ip_hour' => 0]);
    $payload = ['email' => 'limited@example.test', 'consents' => applicationEntryConsents()];
    $this->postJson('/applications/start', $payload)->assertNoContent();
    $first = Applicant::sole();
    $this->postJson('/applications/otp', $payload + ['turnstile_token' => 'token'])->assertTooManyRequests();
    expect($first->refresh()->status)->toBe(ApplicantStatus::RateLimited)
        ->and($first->events()->where('event_type', 'rate_limited')->exists())->toBeTrue()
        ->and($first->consents()->count())->toBe(2)
        ->and(OtpRequest::count())->toBe(0);
    Mail::assertNothingSent();

    $this->travel(61)->minutes();
    $this->postJson('/applications/start', $payload)->assertNoContent();
    $second = Applicant::query()->whereKeyNot($first->id)->sole();
    expect($second->status)->toBe(ApplicantStatus::Unverified)
        ->and($first->refresh()->status)->toBe(ApplicantStatus::RateLimited);
});

test('candidate sessions rotate and expire independently of member sessions', function () {
    $applicant = Applicant::factory()->draft()->create();
    $sessions = app(ApplicantSessions::class);
    $old = $sessions->issue($applicant);
    $new = $sessions->issue($applicant);
    $this->withCookie(ApplicantSessions::COOKIE, $old)->getJson('/applications/session')->assertUnauthorized();
    $this->withCookie(ApplicantSessions::COOKIE, $new)->getJson('/applications/session')->assertOk();
    $this->travel(29)->days();
    $this->getJson('/applications/session')->assertOk();
    $this->travel(29)->days();
    $this->getJson('/applications/session')->assertOk();
    $this->travel(29)->days();
    $this->getJson('/applications/session')->assertOk();
    $this->travel(4)->days();
    $this->getJson('/applications/session')->assertUnauthorized();
    // Nothing is deleted: the replaced and the expired sessions stay as history.
    expect(DB::table('applicant_sessions')->orderBy('id')->pluck('end_reason')->all())->toBe(['replaced', 'expired'])
        ->and(DB::table('applicant_sessions')->whereNull('ended_at')->count())->toBe(0);
});

test('candidate session expires by inactivity and logout revokes its token', function () {
    $applicant = Applicant::factory()->draft()->create();
    $token = app(ApplicantSessions::class)->issue($applicant);
    $this->withCookie(ApplicantSessions::COOKIE, $token)->getJson('/applications/session')->assertOk();
    $this->postJson('/applications/logout')->assertNoContent();
    $this->getJson('/applications/session')->assertUnauthorized();
    expect(DB::table('applicant_sessions')->where('token_hash', hash('sha256', $token))->value('end_reason'))->toBe('logout');
    $new = app(ApplicantSessions::class)->issue($applicant);
    $this->travel(31)->days();
    $this->withCookie(ApplicantSessions::COOKIE, $new)->getJson('/applications/session')->assertUnauthorized();
});

test('candidate session ignores caller supplied id and redacts private visitor headers', function () {
    $applicant = Applicant::factory()->draft()->create();
    $other = Applicant::factory()->draft()->create(['revision' => 99]);
    $token = app(ApplicantSessions::class)->issue($applicant);
    $response = $this->withCookie(ApplicantSessions::COOKIE, $token)->withHeaders([
        'Referer' => 'http://127.0.0.1:5173/?email=private@example.test',
        'User-Agent' => 'private@example.test',
    ])->getJson('/applications/session?applicant_id='.$other->id)->assertOk()->assertJsonPath('revision', $applicant->revision);
    expect($response->headers->get('Cache-Control'))->toContain('no-store');
    $observation = VisitorObservation::query()->latest('id')->first();
    expect($observation->referer)->toBeNull()->and($observation->user_agent)->toBeNull()->and($observation->path)->toBe('applications');
});

test('stateless requests cannot issue OTP or retrieve candidate session', function () {
    $this->withHeaders(['Origin' => 'https://untrusted.example', 'Referer' => 'https://untrusted.example/']);
    $this->postJson('/applications/otp', ['email' => 'a@example.test', 'turnstile_token' => 'token', 'consents' => applicationEntryConsents()])->assertUnauthorized();
    $this->getJson('/applications/session')->assertUnauthorized();
    Mail::assertNothingSent();
});

test('member login revokes a candidate cookie without granting candidate access', function () {
    $candidate = Applicant::factory()->draft()->create();
    $token = app(ApplicantSessions::class)->issue($candidate);
    $member = User::factory()->create();
    $login = OtpRequest::factory()->for($member)->create();
    $this->withCookie(ApplicantSessions::COOKIE, $token)->postJson('/auth/verify', ['otp_request_id' => $login->id, 'code' => '123456'])->assertNoContent();
    expect(DB::table('applicant_sessions')->where('applicant_id', $candidate->id)->whereNull('ended_at')->exists())->toBeFalse()
        ->and(DB::table('applicant_sessions')->where('applicant_id', $candidate->id)->value('end_reason'))->toBe('member_login');
    $this->assertAuthenticatedAs($member);
    $this->getJson('/applications/session')->assertUnauthorized();
});

test('if the candidate session cannot be ended, member login fails and the same code works afterwards', function () {
    $candidate = Applicant::factory()->draft()->create();
    $token = app(ApplicantSessions::class)->issue($candidate);
    $member = User::factory()->create();
    $login = OtpRequest::factory()->for($member)->create();
    app()->instance(ApplicantSessions::class, new class extends ApplicantSessions
    {
        public function revoke(Request $request, string $reason): void
        {
            throw new RuntimeException('applicant sessions unavailable');
        }
    });
    $this->withoutExceptionHandling();
    expect(fn () => $this->withCookie(ApplicantSessions::COOKIE, $token)->postJson('/auth/verify', ['otp_request_id' => $login->id, 'code' => '123456']))
        ->toThrow(RuntimeException::class);
    expect($login->fresh()->status)->not->toBe(OtpRequestStatus::Used)
        ->and(AuthenticatedSession::query()->exists())->toBeFalse()
        ->and(DB::table('applicant_sessions')->where('applicant_id', $candidate->id)->whereNull('ended_at')->exists())->toBeTrue();
    $this->assertGuest('web');

    app()->forgetInstance(ApplicantSessions::class);
    $this->withExceptionHandling();
    $this->withCookie(ApplicantSessions::COOKIE, $token)->postJson('/auth/verify', ['otp_request_id' => $login->id, 'code' => '123456'])->assertNoContent();
    $this->assertAuthenticatedAs($member);
    expect(DB::table('applicant_sessions')->where('applicant_id', $candidate->id)->value('end_reason'))->toBe('member_login');
});

test('expired registration code leaves application unverified', function () {
    $challenge = requestApplicationCode($this, 'a@example.test');
    $this->travel(11)->minutes();
    verifyApplicationCode($this, $challenge)->assertUnprocessable();
    expect(OtpRequest::findOrFail($challenge[0])->status)->toBe(OtpRequestStatus::Expired)
        ->and(Applicant::query()->sole()->status)->toBe(ApplicantStatus::Unverified)
        ->and(DB::table('applicant_sessions')->count())->toBe(0);
});

test('rejected application is renewed only after valid registration code', function () {
    $old = Applicant::factory()->rejected()->create();
    $challenge = requestApplicationCode($this, $old->email);
    expect(Applicant::count())->toBe(1);
    verifyApplicationCode($this, $challenge)->assertOk()->assertExactJson(['status' => 'draft']);
    expect(Applicant::count())->toBe(2)
        ->and($old->refresh()->status)->toBe(ApplicantStatus::Rejected)
        ->and($old->events()->where('event_type', 'reapplication')->count())->toBe(1);
});

test('terminal candidate session exposes status only', function () {
    $applicant = Applicant::factory()->draft()->create();
    $token = app(ApplicantSessions::class)->issue($applicant);
    $applicant->forceFill(['status' => ApplicantStatus::Approved])->save();
    $this->withCookie(ApplicantSessions::COOKIE, $token)->getJson('/applications/session')->assertOk()->assertExactJson(['status' => 'approved', 'whatsapp_url' => 'https://wa.me/5511999999999']);
    $this->getJson('/auth/session')->assertUnauthorized();
});

test('failed application email consumes both budgets and leaves capacity for member login', function () {
    config(['rate_limits.global.email.max_attempts' => 4]);
    $sender = Mockery::mock(EmailSender::class);
    $sender->shouldReceive('sendReserved')->once()->andThrow(new RuntimeException('simulated transport failure'));
    app()->instance(EmailSender::class, $sender);
    $this->postJson('/applications/otp', ['email' => 'a@example.test', 'turnstile_token' => 'token', 'consents' => applicationEntryConsents()])->assertServiceUnavailable();
    expect(RateLimiter::attempts(EmailRateLimiter::HOURLY_KEY))->toBe(1);
    app(ApplicationRateLimiter::class)->mail();
    expect(fn () => app(ApplicationRateLimiter::class)->mail())->toThrow(RateLimitExceededException::class);
    app(EmailRateLimiter::class)->reserve();
    expect(RateLimiter::attempts(EmailRateLimiter::HOURLY_KEY))->toBe(3);
});

test('a resend that fails to send keeps the previous code valid', function () {
    $email = 'resend-fails@example.test';
    $first = requestApplicationCode($this, $email);
    $this->travel(61)->seconds();
    $sender = Mockery::mock(EmailSender::class);
    $sender->shouldReceive('sendReserved')->once()->andThrow(new RuntimeException('simulated transport failure'));
    app()->instance(EmailSender::class, $sender);
    $this->postJson('/applications/otp', ['email' => $email, 'turnstile_token' => 'token', 'consents' => applicationEntryConsents()])->assertServiceUnavailable();

    // The replacement that was never sent is not kept; the first code is still the one to use.
    expect(OtpRequest::query()->where('purpose', OtpPurpose::Registration)->where('email', $email)->pluck('status')->all())->toEqual([OtpRequestStatus::Pending]);
    verifyApplicationCode($this, $first)->assertOk();
});

test('turnstile rejects action mismatch and limits repeated invalid challenges', function () {
    config(['applications.turnstile.action' => 'wrong_action', 'applications.limits.ip_hour' => 2]);
    $payload = ['email' => 'a@example.test', 'turnstile_token' => 'token', 'consents' => applicationEntryConsents()];
    $this->postJson('/applications/otp', $payload)->assertUnprocessable();
    $this->postJson('/applications/otp', $payload)->assertUnprocessable();
    $this->postJson('/applications/otp', $payload)->assertTooManyRequests();
    Http::assertSentCount(2);
    Mail::assertNothingSent();
    expect(Applicant::count())->toBe(0);
});

test('document version, opening and maximum scroll percentage are recorded when the e-mail is sent', function (array $openedKeys, array $scrolledDocuments, array $expectedOpen, array $expectedScroll) {
    // Opened documents carry the current document version (read from the database, so built inside the test).
    $documentVersions = ['personal_data' => app(ApplicationTerms::class)->current('privacy')->version, 'community' => app(ApplicationTerms::class)->current('proposal')->version];
    $openedDocuments = array_intersect_key($documentVersions, array_flip($openedKeys));
    $start = ['email' => 'privacy@example.test'];
    $issue = [...$start, 'turnstile_token' => 'token'];
    $consents = applicationEntryConsents();
    foreach (array_keys($consents) as $key) {
        $partial = ['consents' => array_diff_key($consents, [$key => true])];
        $this->postJson('/applications/start', $start + $partial)->assertUnprocessable()->assertJsonValidationErrors('consents');
        $this->postJson('/applications/otp', $issue + $partial)->assertUnprocessable()->assertJsonValidationErrors('consents');
    }
    $this->postJson('/applications/otp', $issue + ['consents' => [...$consents, 'personal_data' => 'obsolete']])->assertUnprocessable()->assertJsonValidationErrors('consents');
    expect(Applicant::count())->toBe(0)->and(OtpRequest::count())->toBe(0);
    Http::assertNothingSent();
    Mail::assertNothingSent();
    // Everything is stored when the e-mail reaches the server, before Turnstile and OTP proof.
    $this->postJson('/applications/start', $start + ['consents' => $consents, 'opened_documents' => $openedDocuments, 'scrolled_documents' => $scrolledDocuments])->assertNoContent();
    $assertRecorded = function () use ($consents, $documentVersions, $expectedOpen, $expectedScroll) {
        $recorded = Applicant::sole()->consents()->get()->keyBy('consent_key');
        expect($recorded->pluck('version', 'consent_key')->all())->toEqual($consents)
            ->and($recorded->pluck('document_version', 'consent_key')->all())->toEqual($documentVersions)
            ->and($recorded->pluck('document_opened', 'consent_key')->all())->toEqual($expectedOpen)
            ->and($recorded->pluck('document_max_scroll_percent', 'consent_key')->all())->toEqual($expectedScroll)
            ->and($recorded->whereNotNull('accepted_at')->count())->toBe(2);

        return $recorded->pluck('accepted_at', 'consent_key')->map->toIso8601String()->all();
    };
    expect(Applicant::sole()->status)->toBe(ApplicantStatus::Unverified)->and(OtpRequest::count())->toBe(0);
    $acceptedAt = $assertRecorded();
    $this->travel(1)->minute();
    $challenge = requestApplicationCode($this, $start['email']);
    $verify = ['otp_request_id' => $challenge[0], 'code' => $challenge[1]];
    $this->postJson('/applications/verify', $verify + ['consents' => ['personal_data' => app(ApplicationTerms::class)->versionFor('personal_data')]])->assertUnprocessable()->assertJsonValidationErrors('consents');
    $this->postJson('/applications/verify', $verify + ['consents' => $consents])->assertOk();
    // Proof without newer signals keeps the entry records and their original acceptance time.
    expect(Applicant::sole()->status)->toBe(ApplicantStatus::Draft)->and($assertRecorded())->toEqual($acceptedAt);
})->with([
    'both opened, privacy scrolled' => [['personal_data', 'community'], ['personal_data' => 68], ['personal_data' => true, 'community' => true], ['personal_data' => 68, 'community' => null]],
    'scroll without opening' => [['community'], ['community' => 91, 'personal_data' => 47], ['personal_data' => false, 'community' => true], ['personal_data' => null, 'community' => 91]],
    'no clicks' => [[], [], ['personal_data' => false, 'community' => false], ['personal_data' => null, 'community' => null]],
]);

test('refused candidate sessions are logged with the reason only, but a visitor without session is not', function () {
    // In-memory log channel to inspect what is recorded.
    config(['logging.channels.applications' => ['driver' => 'monolog', 'handler' => TestHandler::class]]);
    $handler = Log::channel('applications')->getLogger()->getHandlers()[0];
    $logged = fn () => array_map(fn ($record) => [$record->message, $record->context], $handler->getRecords());

    // A visitor opening /apply without the candidate cookie is the normal case: no log entry.
    $this->getJson('/applications/session')->assertUnauthorized();
    expect($logged())->toBe([]);

    // A candidate cookie that matches no session is recorded with its reason and route, without the token.
    $token = str_repeat('a', 64);
    $this->withCookie(ApplicantSessions::COOKIE, $token)->patchJson('/applications/steps/terms', ['revision' => 1])->assertUnauthorized();
    $records = $logged();
    expect($records)->toHaveCount(1)
        ->and($records[0][0])->toBe('applications.session_rejected')
        ->and($records[0][1])->toMatchArray(['reason' => 'unknown_token', 'method' => 'PATCH', 'path' => 'applications/steps/terms', 'applicant_id' => null])
        ->and($records[0][1])->toHaveKey('request_id')
        ->and(json_encode($records[0][1]))->not->toContain($token);
});

test('application events and candidate session requests keep the request origin, across several IPs', function () {
    $ipOf = fn (?int $observationId) => VisitorObservation::query()->find($observationId)?->ipGeolocation?->ipAddress?->ip;

    $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.10'])
        ->postJson('/applications/start', ['email' => 'origin@example.test', 'consents' => applicationEntryConsents()])->assertNoContent();
    $applicant = Applicant::sole();
    // The event created before any session points to the request that created the application.
    expect($ipOf($applicant->events()->where('event_type', 'created')->sole()->visitor_observation_id))->toBe('203.0.113.10');

    $challenge = requestApplicationCode($this, 'origin@example.test');
    $token = verifyApplicationCode($this, $challenge)->assertOk()->getCookie(ApplicantSessions::COOKIE)->getValue();
    $this->withCookie(ApplicantSessions::COOKIE, $token);
    $session = DB::table('applicant_sessions')->where('applicant_id', $applicant->id)->sole();
    $verified = $applicant->events()->where('event_type', 'email_verified')->sole();
    expect(VisitorObservation::query()->find($verified->visitor_observation_id)->applicant_session_id)->toBe($session->id);

    // The same session used from two other IPs: one session, several requests, each with its IP.
    $this->withServerVariables(['REMOTE_ADDR' => '198.51.100.7'])->getJson('/applications/session')->assertOk();
    $this->withServerVariables(['REMOTE_ADDR' => '192.0.2.44'])->getJson('/applications/session')->assertOk();
    $ips = VisitorObservation::query()->where('applicant_session_id', $session->id)->get()
        ->map(fn (VisitorObservation $observation) => $observation->ipGeolocation?->ipAddress?->ip)->all();
    expect($ips)->toContain('198.51.100.7', '192.0.2.44');

    // Leaving also stays in the session history (paths of these routes are stored redacted).
    $before = VisitorObservation::query()->where('applicant_session_id', $session->id)->count();
    $this->postJson('/applications/logout')->assertNoContent();
    expect(VisitorObservation::query()->where('applicant_session_id', $session->id)->count())->toBe($before + 1);
});

test('verifying another application in a browser with a candidate session records the verification on the new session', function () {
    $previous = Applicant::factory()->draft()->create();
    $previousToken = app(ApplicantSessions::class)->issue($previous);
    $challenge = requestApplicationCode($this, 'second@example.test');
    $this->withCookie(ApplicantSessions::COOKIE, $previousToken);
    verifyApplicationCode($this, $challenge)->assertOk();

    $applicant = Applicant::query()->where('email', 'second@example.test')->sole();
    $session = DB::table('applicant_sessions')->where('applicant_id', $applicant->id)->sole();
    $verified = $applicant->events()->where('event_type', 'email_verified')->sole();
    expect(VisitorObservation::query()->find($verified->visitor_observation_id)->applicant_session_id)->toBe($session->id)
        ->and(DB::table('applicant_sessions')->where('applicant_id', $previous->id)->value('end_reason'))->toBe('replaced');
});

// Each device is [how far the privacy policy was read (null = never opened), whether the e-mail code was confirmed].
test('several devices for the same e-mail keep the highest confirmed reading and the first acceptance', function (array $devices, bool $opened, ?int $read) {
    $email = 'device@example.test';
    $privacy = app(ApplicationTerms::class)->current('privacy')->version;
    $consent = fn () => Applicant::query()->where('active_email', $email)->sole()->consents()->where('consent_key', 'personal_data')->sole();
    $firstAcceptance = null;

    foreach ($devices as [$percent, $confirms]) {
        // Like the form: the same reading goes with the e-mail and with the code.
        $signals = [
            'opened_documents' => $percent === null ? [] : ['personal_data' => $privacy],
            ...($percent === null ? [] : ['scrolled_documents' => ['personal_data' => $percent]]),
        ];
        $this->postJson('/applications/start', ['email' => $email, 'consents' => applicationEntryConsents(), ...$signals])->assertNoContent();
        if ($confirms) {
            verifyApplicationCode($this, requestApplicationCode($this, $email), $signals)->assertOk();
        }
        $firstAcceptance ??= $consent()->accepted_at;
        // The next device comes later, past the code cooldown and the hourly limits.
        $this->travel(1)->hour();
    }

    expect(Applicant::count())->toBe(1)->and(Applicant::sole()->status)->toBe(ApplicantStatus::Draft)
        ->and($consent()->document_opened)->toBe($opened)
        ->and($consent()->document_max_scroll_percent)->toBe($read)
        ->and($consent()->accepted_at->equalTo($firstAcceptance))->toBeTrue();
})->with([
    '100% then 50%' => [[[100, true], [50, true]], true, 100],
    '10%, 100%, 15%, never opened' => [[[10, true], [100, true], [15, true], [null, true]], true, 100],
    'never opened, then 50%' => [[[null, true], [50, true]], true, 50],
    'never opened on any device' => [[[null, true], [null, true]], false, null],
    // After the first code, a start without a code changes nothing.
    '10% confirmed, 100% without a code, 15% confirmed' => [[[10, true], [100, false], [15, true]], true, 15],
]);

test('a confirmed application only gets a new acceptance after the code, not from a start with the e-mail alone', function () {
    $email = 'owner@example.test';
    $this->postJson('/applications/start', ['email' => $email, 'consents' => applicationEntryConsents()])->assertNoContent();
    verifyApplicationCode($this, requestApplicationCode($this, $email))->assertOk();
    $this->travel(1)->hour();

    $current = app(ApplicationTerms::class)->current('personal_data');
    TermsDocumentVersion::query()->create(['document_key' => 'personal_data', 'version' => 'next', 'body' => $current->body, 'is_draft' => false, 'published_at' => now()]);
    $versions = fn () => Applicant::sole()->consents()->where('consent_key', 'personal_data')->pluck('version')->sort()->values()->all();

    $this->postJson('/applications/start', ['email' => $email, 'consents' => applicationEntryConsents()])->assertNoContent();
    expect($versions())->toBe([$current->version]);

    verifyApplicationCode($this, requestApplicationCode($this, $email))->assertOk();
    expect($versions())->toBe([$current->version, 'next']);
});

test('a device that never confirms its code keeps its reading in the abandoned application only', function () {
    $email = 'device@example.test';
    $privacy = app(ApplicationTerms::class)->current('privacy')->version;
    $start = fn (int $percent) => $this->postJson('/applications/start', [
        'email' => $email, 'consents' => applicationEntryConsents(),
        'opened_documents' => ['personal_data' => $privacy], 'scrolled_documents' => ['personal_data' => $percent],
    ])->assertNoContent();

    $start(100);
    $this->travel(1)->hour();
    $start(50);
    verifyApplicationCode($this, requestApplicationCode($this, $email))->assertOk();

    $readings = fn (ApplicantStatus $status) => Applicant::query()->where('status', $status)->sole()
        ->consents()->where('consent_key', 'personal_data')->sole()->document_max_scroll_percent;
    expect($readings(ApplicantStatus::Draft))->toBe(50)->and($readings(ApplicantStatus::Abandoned))->toBe(100);
});
