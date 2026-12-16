<?php

use App\Enums\ApplicantStatus;
use App\Enums\MemberType;
use App\Models\Applicant;
use App\Models\User;
use App\Services\ApplicantSessions;
use App\Services\ApplicationData;
use App\Services\ApplicationTerms;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

uses(RefreshDatabase::class);

beforeEach(function () {
    config([
        'mail.from.address' => 'admin@example.test',
        'applications.support_whatsapp' => '5511999999999',
        'app.frontend_url' => 'https://example.test/platform',
        'applications.turnstile' => ['sitekey' => 'test', 'secret' => 'test', 'hostname' => 'localhost', 'action' => 'application_otp'],
    ]);
    $this->withCredentials()->withHeaders(['Origin' => 'http://127.0.0.1:5173', 'Referer' => 'http://127.0.0.1:5173/gaydevs/platform/']);
    Mail::fake();
    // The terms are published when the migrations run (real time); the frozen clock must come after them.
    DB::table('terms_document_versions')->update(['published_at' => '2026-01-01 00:00:00']);
    $this->travelTo(CarbonImmutable::parse('2026-12-06 12:00:00', 'America/Sao_Paulo'));
});

// A confirmed candidate at the birth date step, with the entry consents recorded and a session cookie.
function birthCandidate($test, array $state = []): Applicant
{
    $a = Applicant::factory()->draft()->create(['first_name' => 'Test', 'last_name' => 'Candidate', 'current_step' => 'birth_date', ...$state]);
    app(ApplicationTerms::class)->record($a, ApplicationTerms::ENTRY_CONSENTS);
    $test->withCookie(ApplicantSessions::COOKIE, app(ApplicantSessions::class)->issue($a));

    return $a;
}

function saveBirthDate($test, Applicant $a, ?string $date)
{
    return $test->patchJson('/applications/steps/birth_date', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'birth_date' => $date]);
}

test('the birth date has its own step, right after the name', function () {
    expect(ApplicationData::STEPS)->toBe(['identification', 'birth_date', 'whatsapp', 'profiles', 'origin', 'collaboration', 'terms', 'ready', 'submitted'])
        ->and(ApplicationData::EDITABLE_STEPS)->toContain('birth_date');
    $a = birthCandidate($this, ['current_step' => 'identification']);
    $this->patchJson('/applications/steps/identification', ['application_id' => $a->id, 'revision' => $a->revision, 'first_name' => 'Test', 'last_name' => 'Candidate'])
        ->assertOk()->assertJsonPath('current_step', 'birth_date');
    // The next step waits for the birth date.
    $this->patchJson('/applications/steps/whatsapp', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'whatsapp' => '(11) 99999-9999'])->assertConflict();
});

test('an adult saves the birth date and moves on', function () {
    $a = birthCandidate($this);
    saveBirthDate($this, $a, '1990-05-20')->assertOk()
        ->assertJsonPath('current_step', 'whatsapp')->assertJsonPath('minor', false)->assertJsonPath('fields.birth_date', '1990-05-20');
    expect($a->refresh()->birth_date->toDateString())->toBe('1990-05-20')
        ->and($a->events()->where('event_type', 'step_completed')->where('step', 'birth_date')->count())->toBe(1)
        ->and($a->events()->where('event_type', 'minor_blocked')->count())->toBe(0);
    $this->getJson('/applications/session')->assertOk()->assertJsonPath('minor', false)->assertJsonPath('fields.birth_date', '1990-05-20');
});

test('invalid, future and implausible birth dates are refused', function (mixed $date) {
    $a = birthCandidate($this);
    saveBirthDate($this, $a, $date)->assertUnprocessable()->assertJsonValidationErrors('birth_date');
    expect($a->refresh()->birth_date)->toBeNull()->and($a->current_step)->toBe('birth_date');
})->with([
    'missing' => [null],
    'not a date' => ['ontem'],
    'wrong format' => ['20/05/1990'],
    'impossible day' => ['1990-02-30'],
    'tomorrow' => ['2026-12-07'],
    'more than 120 years' => ['1905-12-06'],
]);

test('born today and up to 120 years of age are accepted as dates', function (string $date, bool $minor) {
    $a = birthCandidate($this);
    saveBirthDate($this, $a, $date)->assertOk()->assertJsonPath('minor', $minor);
})->with([
    'today' => ['2026-12-06', true],
    '120 years' => ['1905-12-07', false],
]);

test('on February 29 the oldest accepted birth date is March 1, 121 years before', function (string $date, bool $accepted) {
    $this->travelTo(CarbonImmutable::parse('2028-02-29 12:00:00', 'America/Sao_Paulo'));
    $a = birthCandidate($this);
    $response = saveBirthDate($this, $a, $date);
    $accepted ? $response->assertOk() : $response->assertUnprocessable()->assertJsonValidationErrors('birth_date');
})->with([
    '120 years old (birthday tomorrow)' => ['1907-03-01', true],
    '121 years old' => ['1907-02-28', false],
]);

test('the 18th birthday counts from the day itself', function (string $date, bool $minor) {
    $a = birthCandidate($this);
    saveBirthDate($this, $a, $date)->assertOk()->assertJsonPath('minor', $minor)
        ->assertJsonPath('current_step', $minor ? 'birth_date' : 'whatsapp');
})->with([
    'turns 18 today' => ['2008-12-06', false],
    'turns 18 tomorrow' => ['2008-12-07', true],
]);

test('a minor is stopped at the step, the date is kept and locked, and the admin sees the mark', function () {
    $a = birthCandidate($this);
    saveBirthDate($this, $a, '2010-03-14')->assertOk()
        ->assertJsonPath('minor', true)->assertJsonPath('current_step', 'birth_date')->assertJsonPath('fields.birth_date', '2010-03-14');
    expect($a->refresh()->birth_date->toDateString())->toBe('2010-03-14')
        ->and($a->status)->toBe(ApplicantStatus::Draft)
        ->and($a->events()->where('event_type', 'minor_blocked')->where('step', 'birth_date')->count())->toBe(1)
        ->and($a->events()->where('event_type', 'step_completed')->where('step', 'birth_date')->count())->toBe(0);

    // Changing the year to get past the block is refused, and so is any later step or the submission.
    saveBirthDate($this, $a, '1990-03-14')->assertUnprocessable()->assertJsonValidationErrors('birth_date');
    expect($a->refresh()->birth_date->toDateString())->toBe('2010-03-14');
    $this->patchJson('/applications/steps/whatsapp', ['application_id' => $a->id, 'revision' => $a->revision, 'whatsapp' => '(11) 99999-9999'])->assertConflict();
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $a->revision])->assertUnprocessable();
    // The name can still be corrected without unlocking anything.
    $this->patchJson('/applications/steps/identification', ['application_id' => $a->id, 'revision' => $a->revision, 'first_name' => 'Outro', 'last_name' => 'Nome'])
        ->assertOk()->assertJsonPath('current_step', 'birth_date');
    $this->getJson('/applications/session')->assertOk()->assertJsonPath('minor', true)->assertJsonPath('current_step', 'birth_date');

    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $this->actingAs($admin)->getJson('/applications?status=minors')->assertOk()
        ->assertJsonPath('data.0.id', $a->id)->assertJsonPath('data.0.minor', true)->assertJsonMissingPath('data.0.birth_date');
    $this->actingAs($admin)->getJson("/applications/{$a->id}")->assertOk()
        ->assertJsonPath('fields.birth_date', '2010-03-14')->assertJsonFragment(['type' => 'minor_blocked', 'step' => 'birth_date']);
});

test('an adult who goes back and saves a minor date is stopped there again', function () {
    $a = birthCandidate($this, ['current_step' => 'profiles', 'birth_date' => '1990-05-20', 'whatsapp' => '+5511999999999']);
    saveBirthDate($this, $a, '2012-01-01')->assertOk()->assertJsonPath('minor', true)->assertJsonPath('current_step', 'birth_date');
    $this->patchJson('/applications/steps/profiles', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'linkedin' => 'test', 'github_skip_confirmed' => true])->assertConflict();
});

test('on turning 18 the candidate continues from the saved step without changing the date', function () {
    $a = birthCandidate($this);
    saveBirthDate($this, $a, '2008-12-20')->assertOk()->assertJsonPath('minor', true);

    $this->travelTo(CarbonImmutable::parse('2026-12-20 00:30:00', 'America/Sao_Paulo'));
    $this->withCookie(ApplicantSessions::COOKIE, app(ApplicantSessions::class)->issue($a->refresh()));
    $this->getJson('/applications/session')->assertOk()->assertJsonPath('minor', false)->assertJsonPath('current_step', 'birth_date');
    saveBirthDate($this, $a, '2008-12-20')->assertOk()->assertJsonPath('minor', false)->assertJsonPath('current_step', 'whatsapp');
});

test('the age follows the application time zone and February 29 birthdays', function () {
    $data = app(ApplicationData::class);
    // 02:00 UTC on December 7 is still December 6 in São Paulo.
    $this->travelTo(CarbonImmutable::parse('2026-12-07 02:00:00', 'UTC'));
    expect($data->age('2008-12-07'))->toBe(17)->and($data->age('2008-12-06'))->toBe(18);
    // Born on February 29: still 17 on February 28 of a common year, 18 on March 1.
    $this->travelTo(CarbonImmutable::parse('2026-02-28 12:00:00', 'America/Sao_Paulo'));
    expect($data->age('2008-02-29'))->toBe(17);
    $this->travelTo(CarbonImmutable::parse('2026-03-01 12:00:00', 'America/Sao_Paulo'));
    expect($data->age('2008-02-29'))->toBe(18)->and($data->age(null))->toBeNull();
});

test('the minor cutoff agrees with the age, birthdays and February 29 included', function (string $now, array $born) {
    $data = app(ApplicationData::class);
    $this->travelTo(CarbonImmutable::parse($now, 'America/Sao_Paulo'));
    foreach ($born as $date) {
        $minor = $date > $data->minorBirthCutoff()->toDateString();
        expect($minor)->toBe($data->age($date) < ApplicationData::ADULT_AGE, "{$date} on {$now}");
    }
})->with([
    'ordinary day' => ['2026-12-06 12:00:00', ['2008-12-05', '2008-12-06', '2008-12-07']],
    'just after midnight' => ['2026-12-07 00:10:00', ['2008-12-06', '2008-12-07', '2008-12-08']],
    'February 28 of a common year' => ['2026-02-28 12:00:00', ['2008-02-28', '2008-02-29', '2008-03-01']],
    'March 1 of a common year' => ['2026-03-01 12:00:00', ['2008-02-29', '2008-03-01', '2008-03-02']],
    'February 29 of a leap year' => ['2028-02-29 12:00:00', ['2010-02-28', '2010-03-01', '2010-02-27']],
]);

// The admin tabs: minors stopped at the birth date step have their own tab, out of "em andamento".
function adminTabsFixture(): array
{
    return [
        'adult' => Applicant::factory()->draft()->create(['current_step' => 'whatsapp', 'birth_date' => '1990-05-20', 'updated_at' => '2026-12-05 10:00:00']),
        'no date' => Applicant::factory()->draft()->create(['current_step' => 'identification', 'birth_date' => null, 'updated_at' => '2026-12-04 10:00:00']),
        'turns 18 today' => Applicant::factory()->draft()->create(['current_step' => 'whatsapp', 'birth_date' => '2008-12-06', 'updated_at' => '2026-12-03 10:00:00']),
        'older minor' => Applicant::factory()->draft()->create(['current_step' => 'birth_date', 'birth_date' => '2008-12-07', 'updated_at' => '2026-12-01 10:00:00']),
        'newer minor' => Applicant::factory()->draft()->create(['current_step' => 'birth_date', 'birth_date' => '2014-01-01', 'updated_at' => '2026-12-02 10:00:00']),
    ];
}

test('minors have their own tab, most recently active first, and leave "em andamento" and its count', function () {
    $a = adminTabsFixture();
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);

    $minors = $this->actingAs($admin)->getJson('/applications?status=minors')->assertOk()->assertJsonPath('status', 'minors');
    expect(collect($minors->json('data'))->pluck('id')->all())->toBe([$a['newer minor']->id, $a['older minor']->id])
        ->and(collect($minors->json('data'))->pluck('minor')->unique()->all())->toBe([true])
        ->and($minors->json('counts'))->toBe(['pending' => 0, 'draft' => 3, 'minors' => 2, 'approved' => 0, 'rejected' => 0, 'others' => 0]);

    $drafts = $this->actingAs($admin)->getJson('/applications?status=draft')->assertOk();
    expect(collect($drafts->json('data'))->pluck('id')->all())->toBe([$a['adult']->id, $a['no date']->id, $a['turns 18 today']->id]);
});

test('a minor who turns 18 goes back to "em andamento" on their own', function () {
    $a = adminTabsFixture();
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $this->travelTo(CarbonImmutable::parse('2026-12-07 00:30:00', 'America/Sao_Paulo'));

    $minors = $this->actingAs($admin)->getJson('/applications?status=minors')->assertOk();
    expect(collect($minors->json('data'))->pluck('id')->all())->toBe([$a['newer minor']->id])
        ->and($minors->json('counts.minors'))->toBe(1)->and($minors->json('counts.draft'))->toBe(4);
    $drafts = $this->actingAs($admin)->getJson('/applications?status=draft')->assertOk();
    expect(collect($drafts->json('data'))->pluck('id'))->toContain($a['older minor']->id);
});

test('the minors tab follows the application time zone', function () {
    $a = adminTabsFixture();
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    // 02:00 UTC on December 7 is still December 6 in São Paulo: whoever turns 18 on the 7th is still a minor.
    $this->travelTo(CarbonImmutable::parse('2026-12-07 02:00:00', 'UTC'));
    $minors = $this->actingAs($admin)->getJson('/applications?status=minors')->assertOk();
    expect(collect($minors->json('data'))->pluck('id'))->toContain($a['older minor']->id)
        ->and($minors->json('counts.minors'))->toBe(2);
});

test('only drafts go to the minors tab: an application with a minor date in another status stays where it is', function () {
    // Not reachable through the form (submission requires 18), but a date written straight to the database must not move it.
    $pending = Applicant::factory()->draft()->create(['status' => ApplicantStatus::Pending, 'current_step' => 'submitted', 'submitted_at' => now(), 'birth_date' => '2012-01-01']);
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $this->actingAs($admin)->getJson('/applications?status=minors')->assertOk()
        ->assertJsonCount(0, 'data')->assertJsonPath('counts.minors', 0)->assertJsonPath('counts.pending', 1);
    $this->actingAs($admin)->getJson('/applications?status=pending')->assertOk()->assertJsonPath('data.0.id', $pending->id);
});

test('the minors tab is for admins only', function () {
    adminTabsFixture();
    $this->getJson('/applications?status=minors')->assertUnauthorized();
    $member = User::factory()->create(['member_type' => MemberType::MEMBER]);
    $this->actingAs($member)->getJson('/applications?status=minors')->assertForbidden();
});

test('minors are not counted under "outros" and an unknown tab is refused', function () {
    adminTabsFixture();
    Applicant::factory()->create(['status' => ApplicantStatus::Unverified]);
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $this->actingAs($admin)->getJson('/applications?status=others')->assertOk()
        ->assertJsonPath('counts.others', 1)->assertJsonPath('counts.minors', 2)->assertJsonCount(1, 'data');
    $this->actingAs($admin)->getJson('/applications?status=menores')->assertUnprocessable()->assertJsonValidationErrors('status');
});

test('submission requires the birth date of an adult', function () {
    $a = birthCandidate($this, [
        'current_step' => 'ready', 'whatsapp' => '+5511999999999', 'linkedin' => 'https://linkedin.com/in/test',
        'github_skip_confirmed_at' => now(), 'referral_source' => 'amigo', 'collaboration_interest' => false,
        'collaboration_community' => false, 'collaboration_platform' => false,
    ]);
    $terms = app(ApplicationTerms::class);
    $terms->record($a, ApplicationTerms::TERMS_STEP_CONSENTS);
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $a->revision])->assertUnprocessable()->assertJsonValidationErrors('birth_date');

    // A minor date written straight to the database is still refused on submission.
    $a->forceFill(['birth_date' => '2010-01-01'])->save();
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $a->revision])->assertUnprocessable()->assertJsonValidationErrors('birth_date');

    $a->forceFill(['birth_date' => '1990-01-01'])->save();
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $a->revision])->assertOk()->assertJsonPath('status', 'pending');
    expect(DB::table('application_notifications')->count())->toBe(1);
});
