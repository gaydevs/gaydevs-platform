<?php

use App\Models\Applicant;
use App\Models\TermsDocumentVersion;
use App\Models\User;
use App\Models\VisitorObservation;
use App\Services\ApplicationAvailability;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('public config depends only on valid settings and never exposes private configuration', function () {
    config(['applications.turnstile.secret' => null]);
    $this->getJson('/applications/config')->assertOk()->assertExactJson(['enabled' => false]);
    config([
        'mail.from.address' => 'admin@example.test',
        'app.frontend_url' => 'http://localhost:5173/gaydevs/platform',
        'applications.support_whatsapp' => '5511999999999',
        'applications.turnstile' => ['sitekey' => 'public-test', 'secret' => 'private-test', 'hostname' => 'localhost', 'action' => 'application_otp'],
    ]);
    $this->getJson('/applications/config')->assertOk()->assertExactJson([
        'enabled' => true, 'sitekey' => 'public-test', 'action' => 'application_otp', 'cooldown' => 60,
    ]);
});

test('the session carries no onboarding and the old seen route is gone', function () {
    $applicant = Applicant::factory()->draft()->create(['status' => 'approved']);
    $member = User::factory()->create(['applicant_id' => $applicant->id]);
    $this->actingAs($member)->getJson('/auth/session')->assertOk()
        ->assertJsonMissingPath('user.onboarding_required')
        ->assertJsonMissingPath('user.onboarding_eligible');
    $this->postJson('/me/onboarding/seen')->assertNotFound();
});

test('production refuses activation while a current text is a draft', function () {
    config([
        'mail.from.address' => 'admin@example.test',
        'app.frontend_url' => 'https://example.test/platform',
        'applications.support_whatsapp' => '5511999999999',
        'applications.turnstile' => ['sitekey' => 'public-test', 'secret' => 'private-test', 'hostname' => 'example.test', 'action' => 'application_otp'],
        'mail.default' => 'smtp',
    ]);
    $original = app()->environment();
    app()->instance('env', 'production');
    try {
        // With the published final texts, nothing else in this configuration blocks the registration.
        $this->getJson('/applications/config')->assertOk()->assertJsonPath('enabled', true);

        TermsDocumentVersion::query()->create([
            'document_key' => 'privacy', 'version' => 'next-draft', 'body' => ['sections' => []], 'is_draft' => true, 'published_at' => now(),
        ]);
        $this->getJson('/applications/config')->assertOk()->assertExactJson(['enabled' => false]);
    } finally {
        app()->instance('env', $original);
    }
});

test('production refuses activation when the applicant cookie is not Secure', function () {
    config([
        'mail.from.address' => 'admin@example.test',
        'app.frontend_url' => 'https://example.test/platform',
        'applications.support_whatsapp' => '5511999999999',
        'applications.turnstile' => ['sitekey' => 'public-test', 'secret' => 'private-test', 'hostname' => 'example.test', 'action' => 'application_otp'],
        'mail.default' => 'smtp',
    ]);
    $original = app()->environment();
    app()->instance('env', 'production');
    try {
        $this->getJson('/applications/config')->assertOk()->assertJsonPath('enabled', true);
        config(['applications.session.secure' => false]);
        $this->getJson('/applications/config')->assertOk()->assertExactJson(['enabled' => false]);
    } finally {
        app()->instance('env', $original);
    }
});

test('outside production an insecure applicant cookie does not block the registration', function () {
    config([
        'mail.from.address' => 'admin@example.test',
        'app.frontend_url' => 'http://localhost:5173/gaydevs/platform',
        'applications.support_whatsapp' => '5511999999999',
        'applications.turnstile' => ['sitekey' => 'public-test', 'secret' => 'private-test', 'hostname' => 'localhost', 'action' => 'application_otp'],
        'applications.session.secure' => false,
    ]);
    $this->getJson('/applications/config')->assertOk()->assertJsonPath('enabled', true);
});

test('shared authentication observations redact private page referer', function () {
    $this->actingAs(User::factory()->create())->withHeaders(['Referer' => 'http://127.0.0.1:5173/gaydevs/platform/applicants/private-id?email=private@example.test'])
        ->getJson('/auth/session')->assertOk();
    $observation = VisitorObservation::query()->latest('id')->firstOrFail();
    expect($observation->referer)->toBeNull()->and($observation->path)->toBe('auth/session');
});

test('frontend URL is consumed as configured and only cannot be empty, counting a bare slash as empty', function () {
    expect(ApplicationAvailability::frontendUrlConfigured('http://localhost:5173/gaydevs/platform'))->toBeTrue()
        ->and(ApplicationAvailability::frontendUrlConfigured('http://example.test/platform?x=1#anchor'))->toBeTrue()
        ->and(ApplicationAvailability::frontendUrlConfigured(''))->toBeFalse()
        ->and(ApplicationAvailability::frontendUrlConfigured('/'))->toBeFalse()
        ->and(ApplicationAvailability::frontendUrlConfigured(' // '))->toBeFalse();
});

test('a bare slash as frontend URL disables registration', function () {
    config([
        'mail.from.address' => 'admin@example.test',
        'app.frontend_url' => '/',
        'applications.support_whatsapp' => '5511999999999',
        'applications.turnstile' => ['sitekey' => 'public-test', 'secret' => 'private-test', 'hostname' => 'localhost', 'action' => 'application_otp'],
    ]);
    $this->getJson('/applications/config')->assertOk()->assertExactJson(['enabled' => false]);
});

test('production takes applications only when every mailer that may send them really delivers', function (array $mail, bool $enabled) {
    config([
        'mail.from.address' => 'admin@example.test',
        'app.frontend_url' => 'https://example.test/platform',
        'applications.support_whatsapp' => '5511999999999',
        'applications.turnstile' => ['sitekey' => 'public-test', 'secret' => 'private-test', 'hostname' => 'example.test', 'action' => 'application_otp'],
        'mail.mailers.quiet' => ['transport' => 'log'],
        'mail.mailers.smtp_then_ses' => ['transport' => 'failover', 'mailers' => ['smtp', 'ses']],
        'mail.mailers.nested' => ['transport' => 'roundrobin', 'mailers' => ['smtp', 'failover']],
        ...$mail,
    ]);
    $original = app()->environment();
    app()->instance('env', 'production');
    try {
        $this->getJson('/applications/config')->assertOk()->assertJsonPath('enabled', $enabled);
        expect(ApplicationAvailability::mailDelivers())->toBe($enabled);
    } finally {
        app()->instance('env', $original);
    }
})->with([
    'direct smtp' => [['mail.default' => 'smtp'], true],
    'failover between real transports' => [['mail.default' => 'smtp_then_ses'], true],
    'failover that falls back to log' => [['mail.default' => 'failover'], false],
    'a log mailer under another name' => [['mail.default' => 'quiet'], false],
    'a nested fallback to log' => [['mail.default' => 'nested'], false],
    'an unknown mailer' => [['mail.default' => 'missing'], false],
]);

test('outside production a log mailer still takes applications for isolated QA', function () {
    config(['mail.default' => 'log', 'mail.mailers.log' => ['transport' => 'log']]);

    expect(ApplicationAvailability::mailDelivers())->toBeTrue();
});
