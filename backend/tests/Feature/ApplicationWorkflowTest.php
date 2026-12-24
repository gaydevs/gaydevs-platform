<?php

use App\Enums\ApplicantStatus;
use App\Enums\MemberType;
use App\Mail\ApplicationSubmittedMail;
use App\Models\Applicant;
use App\Models\User;
use App\Services\ApplicantLifecycle;
use App\Services\ApplicantSessions;
use App\Services\ApplicationData;
use App\Services\ApplicationNotifications;
use App\Services\ApplicationRateLimiter;
use App\Services\ApplicationTerms;
use App\Services\AuthenticatedSessionManager;
use App\Services\EmailSender;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-24 10:00:00', 'America/Sao_Paulo'));
    config([
        'mail.from.address' => 'admin@example.test',
        'applications.support_whatsapp' => '5511999999999',
        'app.frontend_url' => 'https://example.test/platform',
        'applications.turnstile' => ['sitekey' => 'test', 'secret' => 'test', 'hostname' => 'localhost', 'action' => 'application_otp'],
    ]);
    $this->withCredentials()->withHeaders(['Origin' => 'http://127.0.0.1:5173', 'Referer' => 'http://127.0.0.1:5173/gaydevs/platform/']);
    Mail::fake();
});

function workflowCandidate($test): Applicant
{
    $a = Applicant::factory()->draft()->create();
    app(ApplicationTerms::class)->record($a, ApplicationTerms::ENTRY_CONSENTS); // as recorded on the e-mail screen
    $test->withCookie(ApplicantSessions::COOKIE, app(ApplicantSessions::class)->issue($a));

    return $a;
}

function workflowReady($test): Applicant
{
    $a = workflowCandidate($test);
    $test->patchJson('/applications/steps/identification', ['application_id' => $a->id, 'revision' => $a->revision, 'first_name' => 'Test', 'last_name' => 'Candidate'])->assertOk();
    $test->patchJson('/applications/steps/birth_date', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'birth_date' => '1990-05-20'])->assertOk();
    // The WhatsApp number has its own step and is validated there.
    $test->patchJson('/applications/steps/whatsapp', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'whatsapp' => 'abc'])->assertUnprocessable();
    $test->patchJson('/applications/steps/whatsapp', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'whatsapp' => '(11) 99999-9999'])->assertOk();
    $test->patchJson('/applications/steps/profiles', [
        'application_id' => $a->id, 'revision' => $a->refresh()->revision, 'linkedin' => 'test-candidate', 'github' => null, 'github_skip_confirmed' => true,
        'instagram' => '@test.candidate', 'consents' => ['external_profiles' => app(ApplicationTerms::class)->versionFor('gay')],
    ])->assertOk();
    $test->patchJson('/applications/steps/origin', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'referral_source' => 'Um evento específico'])->assertOk();
    // Collaboration interest has its own step and is required there.
    $test->patchJson('/applications/steps/collaboration', ['application_id' => $a->id, 'revision' => $a->refresh()->revision])->assertUnprocessable();
    $test->patchJson('/applications/steps/collaboration', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'collaboration_community' => false, 'collaboration_platform' => true, 'collaboration_other' => '  posso ajudar com design  '])->assertOk();
    $acceptances = workflowAcceptances();
    $test->patchJson('/applications/steps/terms', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'consents' => $acceptances])->assertOk();

    return $a->refresh();
}

function workflowPending(): Applicant
{
    return Applicant::factory()->draft()->create([
        'first_name' => 'Test', 'last_name' => 'Candidate', 'status' => ApplicantStatus::Pending, 'submitted_at' => now(),
    ]);
}

function workflowAcceptances(): array
{
    $terms = app(ApplicationTerms::class);

    return collect(array_keys($terms->texts()))->mapWithKeys(fn ($key) => [$key => $terms->versionFor($key)])->all();
}

test('public terms contain no private contact and are versioned', function () {
    $this->getJson('/applications/terms')->assertOk()->assertJsonPath('version', app(ApplicationTerms::class)->versionFor('personal_data'))
        ->assertJsonPath('proposal.version', app(ApplicationTerms::class)->current('proposal')->version)
        ->assertJsonFragment(['key' => 'community', 'version' => app(ApplicationTerms::class)->versionFor('community')])
        ->assertJsonFragment(['key' => 'personal_data', 'version' => app(ApplicationTerms::class)->versionFor('personal_data')])
        ->assertJsonCount(7, 'consents')->assertJsonMissing(['key' => 'external_profiles'])->assertJsonMissing(['whatsapp_url' => 'https://wa.me/5511999999999']);
});

test('wizard saves canonical fields and submits exactly one notification intent', function () {
    $a = workflowReady($this);
    expect($a->whatsapp)->toBe('+5511999999999')
        ->and($a->linkedin)->toBe('https://linkedin.com/in/test-candidate')
        ->and($a->instagram)->toBe('https://instagram.com/test.candidate')
        ->and($a->consents()->count())->toBe(7)
        ->and($a->birth_date->toDateString())->toBe('1990-05-20')
        ->and($a->events()->where('event_type', 'step_completed')->count())->toBe(7);
    $this->getJson('/applications/session')->assertOk()->assertJsonPath('fields.referral_source', 'Um evento específico')
        ->assertJsonPath('fields.collaboration_interest', true)->assertJsonPath('fields.collaboration_community', false)
        ->assertJsonPath('fields.collaboration_platform', true)->assertJsonPath('fields.collaboration_other', 'posso ajudar com design')
        ->assertJsonPath('current_step', 'ready');
    $revision = $a->revision;
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $revision])->assertOk()->assertJsonPath('status', 'pending');
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $revision])->assertOk()->assertJsonPath('status', 'pending');
    expect(DB::table('application_notifications')->count())->toBe(1)
        ->and($a->refresh()->status)->toBe(ApplicantStatus::Pending)
        ->and($a->events()->where('event_type', 'submitted')->count())->toBe(1);
    $this->patchJson('/applications/steps/origin', ['application_id' => $a->id, 'revision' => $a->revision, 'referral_source' => 'Other', 'collaboration_interest' => true])->assertConflict();
    Mail::assertNothingSent();
});

test('candidate cannot skip steps or submit incomplete data and stale revision is refused', function () {
    $a = workflowCandidate($this);
    $this->patchJson('/applications/steps/origin', ['application_id' => $a->id, 'revision' => $a->revision])->assertConflict();
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $a->revision])->assertUnprocessable();
    $this->patchJson('/applications/steps/identification', ['application_id' => $a->id, 'revision' => $a->revision, 'first_name' => 'Test', 'last_name' => 'Candidate', 'whatsapp' => '+12025550123', 'status' => 'approved', 'email' => 'attacker@example.test'])->assertOk();
    $this->patchJson('/applications/steps/identification', ['application_id' => $a->id, 'revision' => $a->revision, 'first_name' => 'Test', 'last_name' => 'Candidate', 'whatsapp' => '+12025550123'])->assertConflict();
    expect($a->refresh()->status)->toBe(ApplicantStatus::Draft)
        ->and($a->email)->not->toBe('attacker@example.test')
        ->and(DB::table('application_notifications')->count())->toBe(0);
});

test('a tab still showing another application cannot change the one in the session', function () {
    $shown = workflowCandidate($this); // the first tab loaded this application
    $current = workflowCandidate($this); // another tab signed in with another e-mail; the cookie is shared
    $this->getJson('/applications/session')->assertOk()->assertJsonPath('id', $current->id);
    // Same step and revision on both: only the application id tells them apart.
    expect($shown->revision)->toBe($current->revision)->and($shown->current_step)->toBe($current->current_step);

    $identification = ['revision' => $current->revision, 'first_name' => 'Aba', 'last_name' => 'Antiga'];
    $this->patchJson('/applications/steps/identification', ['application_id' => $shown->id, ...$identification])
        ->assertConflict()->assertJsonPath('message', 'Esta aba mostrava outra candidatura. Agora ela mostra a do último e-mail confirmado neste navegador.');
    $this->patchJson('/applications/steps/identification', $identification)->assertConflict();
    // A revision that is not the current one, on the application the tab shows, is the ordinary conflict: the tab reloads it on its own.
    $this->patchJson('/applications/steps/identification', ['application_id' => $current->id, ...$identification, 'revision' => $current->revision + 1])
        ->assertConflict()->assertJsonPath('message', 'A candidatura mudou em outra aba ou dispositivo. Esta tela agora mostra a versão atual.');
    $this->postJson('/applications/submit', ['application_id' => $shown->id, 'revision' => $current->revision])->assertConflict();
    $this->postJson('/applications/submit', ['revision' => $current->revision])->assertConflict();
    expect($current->refresh()->first_name)->not->toBe('Aba')
        ->and($current->revision)->toBe($shown->revision)
        ->and($current->status)->toBe(ApplicantStatus::Draft);

    $this->patchJson('/applications/steps/identification', ['application_id' => $current->id, ...$identification])->assertOk();
    expect($current->refresh()->first_name)->toBe('Aba');
});

test('profile step needs no separate consent and still requires confirming the github absence', function () {
    $a = workflowCandidate($this);
    $a->forceFill(['current_step' => 'profiles'])->save();
    $this->patchJson('/applications/steps/profiles', ['application_id' => $a->id, 'revision' => $a->revision, 'linkedin' => 'test'])->assertUnprocessable();
    expect($a->refresh()->linkedin)->toBeNull();
    $this->patchJson('/applications/steps/profiles', ['application_id' => $a->id, 'revision' => $a->revision, 'linkedin' => 'test', 'github_skip_confirmed' => true])->assertOk();
    expect($a->refresh()->linkedin)->toBe('https://linkedin.com/in/test')
        ->and($a->consents()->where('consent_key', 'external_profiles')->exists())->toBeFalse();
});

test('the final step needs the acceptance of the progressive proposal too', function () {
    $a = workflowCandidate($this);
    $a->forceFill(['current_step' => 'terms'])->save();
    $without = collect(workflowAcceptances())->except('values')->all();

    $this->patchJson('/applications/steps/terms', ['application_id' => $a->id, 'revision' => $a->revision, 'consents' => $without])->assertUnprocessable();
    $this->patchJson('/applications/steps/terms', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'consents' => workflowAcceptances()])->assertOk();
    expect($a->consents()->where('consent_key', 'values')->count())->toBe(1);
});

test('the final step records whether the group rules were opened and how far they were read', function () {
    $a = workflowCandidate($this);
    $a->forceFill(['current_step' => 'terms'])->save();
    $rules = app(ApplicationTerms::class)->current('rules');
    $save = fn (array $signals = []) => $this->patchJson('/applications/steps/terms', ['application_id' => $a->id, 'revision' => $a->refresh()->revision, 'consents' => workflowAcceptances(), ...$signals]);
    $recorded = fn (string $column) => $a->consents()->whereIn('consent_key', ['sfw', 'nsfw'])->orderBy('consent_key')->get()->pluck($column)->all();

    // The entry documents are not accepted through this step.
    $save(['opened_documents' => ['personal_data' => $rules->version]])->assertUnprocessable();

    $save()->assertOk();
    expect($recorded('document_opened'))->toBe([false, false])
        ->and($recorded('document_max_scroll_percent'))->toBe([null, null])
        ->and($recorded('document_version_id'))->toBe([$rules->id, $rules->id]);

    $save(['opened_documents' => ['sfw' => $rules->version, 'nsfw' => $rules->version], 'scrolled_documents' => ['sfw' => 80, 'nsfw' => 80]])->assertOk();
    // Going back and finishing again without opening keeps what was read.
    $save()->assertOk();
    expect($recorded('document_opened'))->toBe([true, true])
        ->and($recorded('document_max_scroll_percent'))->toBe([80, 80]);
});

test('the final step records the reading of the progressive proposal on its own', function () {
    $a = workflowCandidate($this);
    $a->forceFill(['current_step' => 'terms'])->save();
    $progressive = app(ApplicationTerms::class)->current('progressive');

    $this->patchJson('/applications/steps/terms', [
        'application_id' => $a->id, 'revision' => $a->revision, 'consents' => workflowAcceptances(),
        'opened_documents' => ['values' => $progressive->version], 'scrolled_documents' => ['values' => 60],
    ])->assertOk();

    $values = $a->consents()->where('consent_key', 'values')->sole();
    expect($values->document_version_id)->toBe($progressive->id)
        ->and($values->document_opened)->toBeTrue()
        ->and($values->document_max_scroll_percent)->toBe(60)
        // The rules were not opened.
        ->and($a->consents()->where('consent_key', 'sfw')->sole()->document_opened)->toBeFalse();
});

test('submission rechecks current consents and rolls back if notification insert fails', function () {
    $a = workflowReady($this);
    // A final-step acceptance missing at submission blocks it until the step is confirmed again.
    $a->consents()->where('consent_key', 'sfw')->delete();
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $a->revision])->assertUnprocessable();
    expect($a->refresh()->status)->toBe(ApplicantStatus::Draft)->and(DB::table('application_notifications')->count())->toBe(0);
    $this->patchJson('/applications/steps/terms', ['application_id' => $a->id, 'revision' => $a->revision, 'consents' => workflowAcceptances()])->assertOk();
    $notifications = Mockery::mock(ApplicationNotifications::class);
    $notifications->shouldReceive('enqueue')->once()->andThrow(new RuntimeException('simulated failure'));
    app()->instance(ApplicationNotifications::class, $notifications);
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $a->refresh()->revision])->assertServerError();
    expect($a->refresh()->status)->toBe(ApplicantStatus::Draft)->and($a->events()->where('event_type', 'submitted')->count())->toBe(0);
});

test('admin routes reject visitors members and candidates and sort by submission', function () {
    $a = workflowPending();
    $b = workflowPending();
    $b->forceFill(['submitted_at' => now()->subDay()])->save();
    $this->getJson('/applications')->assertUnauthorized();
    workflowCandidate($this);
    $this->getJson('/applications')->assertUnauthorized();
    $this->actingAs(User::factory()->create())->getJson('/applications')->assertForbidden();
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    // The admin list lives at the bare /applications prefix and stays private like the candidate routes.
    $a->forceFill(['referral_source' => 'amigo', 'collaboration_interest' => true])->save();
    $this->actingAs($admin)->getJson('/applications')->assertOk()->assertJsonPath('data.0.id', $b->id)->assertJsonPath('data.1.id', $a->id)
        ->assertHeader('Cache-Control', 'no-store, private')
        // Queue cards carry what the admin triages by, plus the pending total for the heading.
        ->assertJsonPath('data.1.referral_source', 'amigo')->assertJsonPath('data.1.collaboration_interest', true)
        ->assertJsonPath('data.0.collaboration_interest', false)->assertJsonPath('total', 2);
    // Every field collected by the wizard reaches the admin review.
    $this->getJson('/applications/'.$a->id)->assertOk()->assertJsonPath('fields.email', $a->email)
        ->assertJsonStructure(['fields' => [
            'email', 'first_name', 'last_name', 'whatsapp', 'linkedin', 'github', 'instagram', 'referral_source',
            'collaboration_interest', 'collaboration_community', 'collaboration_platform', 'collaboration_other', 'github_skip_confirmed',
        ]]);
    $this->patchJson('/applications/'.$a->id, ['first_name' => 'Other'])->assertStatus(405);
});

test('admin tabs list each status with counts, others included, and non-pending applications open read-only', function () {
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN, 'name' => 'Admin Gdev']);
    $pending = workflowPending();
    $draft = Applicant::factory()->draft()->create(['current_step' => 'profiles']);
    $olderDraft = Applicant::factory()->draft()->create();
    $olderDraft->forceFill(['updated_at' => now()->subDay()])->saveQuietly();
    $approved = Applicant::factory()->rejected()->create(['status' => ApplicantStatus::Approved, 'reviewed_by' => $admin->id, 'reviewed_at' => now()->subHour()]);
    $rejected = Applicant::factory()->rejected()->create(['reviewed_by' => $admin->id]);
    $unverified = Applicant::factory()->create();
    $abandoned = Applicant::factory()->create(['status' => ApplicantStatus::Abandoned]);
    $abandoned->forceFill(['created_at' => now()->subDay()])->saveQuietly();
    $this->actingAs($admin);

    $this->getJson('/applications')->assertOk()->assertJsonPath('status', 'pending')->assertJsonPath('data.0.id', $pending->id)
        ->assertJsonPath('counts', ['pending' => 1, 'draft' => 2, 'minors' => 0, 'approved' => 1, 'rejected' => 1, 'others' => 2]);
    // In progress: most recently active first, with the step and the confirmed e-mail (a draft may have no name yet).
    $this->getJson('/applications?status=draft')->assertOk()->assertJsonCount(2, 'data')
        ->assertJsonPath('data.0.id', $draft->id)->assertJsonPath('data.0.current_step', 'profiles')->assertJsonPath('data.0.email', $draft->email)
        ->assertJsonPath('data.1.id', $olderDraft->id);
    $this->getJson('/applications?status=approved')->assertJsonPath('data.0.id', $approved->id)->assertJsonPath('data.0.reviewed_by_name', 'Admin Gdev');
    $this->getJson('/applications?status=rejected')->assertJsonPath('data.0.id', $rejected->id);
    // Others: every remaining status, newest first, each card with its own status.
    $this->getJson('/applications?status=others')->assertOk()->assertJsonCount(2, 'data')
        ->assertJsonPath('data.0.id', $unverified->id)->assertJsonPath('data.0.status', 'unverified')
        ->assertJsonPath('data.1.id', $abandoned->id)->assertJsonPath('data.1.status', 'abandoned');
    $this->getJson('/applications?status=unverified')->assertUnprocessable();
    // Page size: lazy loading pages and the live refresh of everything on screen.
    $this->getJson('/applications?status=draft&per_page=1')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('last_page', 2)->assertJsonPath('total', 2);
    $this->getJson('/applications?per_page=101')->assertUnprocessable();
    $this->getJson('/applications/'.$unverified->id)->assertOk()->assertJsonPath('status', 'unverified');
    $this->postJson('/applications/'.$unverified->id.'/approve')->assertConflict();

    $this->getJson('/applications/'.$draft->id)->assertOk()->assertJsonPath('status', 'draft')->assertJsonPath('current_step', 'profiles');
    $this->postJson('/applications/'.$draft->id.'/approve')->assertConflict();
    $this->postJson('/applications/'.$draft->id.'/reject')->assertConflict();
    $this->patchJson('/applications/'.$draft->id.'/notes', ['revision' => $draft->revision, 'admin_notes' => 'x'])->assertConflict();
    expect($draft->refresh()->status)->toBe(ApplicantStatus::Draft);
});

test('the admin detail shows each acceptance with the text the candidate agreed to', function () {
    $a = workflowReady($this);
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $a->revision])->assertOk();
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $consents = collect($this->actingAs($admin)->getJson('/applications/'.$a->id)->assertOk()->json('consents'))->keyBy('consent_key');
    // The record has the lifecycle events, without one entry per form step.
    $types = collect($this->getJson('/applications/'.$a->id)->json('events'))->pluck('type');
    expect($types->all())->toContain('submitted')->not->toContain('step_completed');
    expect($consents['gay']['text'])->toBe('sou gay')
        ->and($consents['personal_data']['text'])->toBe(app(ApplicationTerms::class)->texts()['personal_data'])
        // Same ISO 8601 format with offset as submitted_at, so the record orders correctly.
        ->and($consents['gay']['accepted_at'])->toMatch('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/');
});

test('admin notes use revision and approval and rejection remain atomic', function () {
    $a = workflowPending();
    $b = workflowPending();
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $this->actingAs($admin)->patchJson('/applications/'.$a->id.'/notes', ['revision' => $a->revision, 'admin_notes' => 'Internal note', 'first_name' => 'Other'])->assertOk();
    expect($a->refresh()->first_name)->toBe('Test')->and($a->admin_notes)->toBe('Internal note');
    $this->patchJson('/applications/'.$a->id.'/notes', ['revision' => 0, 'admin_notes' => 'Stale'])->assertConflict();
    $this->postJson('/applications/'.$a->id.'/approve')->assertOk()->assertJsonPath('status', 'approved');
    $this->postJson('/applications/'.$a->id.'/approve')->assertOk();
    $this->postJson('/applications/'.$a->id.'/reject')->assertConflict();
    expect(User::where('applicant_id', $a->id)->count())->toBe(1)
        ->and($a->refresh()->reviewed_by)->toBe($admin->id);
    // The decided application names who decided it, also in its record of events.
    // Once approved it points at the member it became; a pending or rejected one has none.
    $this->getJson('/applications/'.$a->id)->assertJsonPath('member_id', User::where('applicant_id', $a->id)->value('id'));
    $this->getJson('/applications/'.$b->id)->assertJsonPath('member_id', null);
    $events = collect($this->getJson('/applications/'.$a->id)->assertJsonPath('reviewed_by_name', $admin->name)->json('events'));
    expect($events->pluck('type')->all())->toContain('notes_updated', 'approved')
        ->and($events->firstWhere('type', 'approved')['actor_name'])->toBe($admin->name);
    $this->postJson('/applications/'.$b->id.'/reject')->assertOk()->assertJsonPath('status', 'rejected');
    expect($b->refresh()->member)->toBeNull();
});

test('outbox sends the summary only once and reserves shared budget', function () {
    $a = workflowReady($this);
    $this->postJson('/applications/submit', ['application_id' => $a->id, 'revision' => $a->revision])->assertOk();
    $worker = app(ApplicationNotifications::class);
    expect($worker->process())->toBe(1)->and($worker->process())->toBe(0);
    Mail::assertSent(ApplicationSubmittedMail::class, fn ($mail) => $mail->count === 1 && $mail->queueUrl === 'https://example.test/platform/applicants' && $mail->hasTo('admin@example.test'));
    expect(DB::table('application_notifications')->where('applicant_id', $a->id)->value('status'))->toBe('sent');
});

test('the daily summary counts every pending application in a single e-mail, without personal data', function () {
    $worker = app(ApplicationNotifications::class);
    $first = workflowPending();
    $first->forceFill(['email' => 'ana@example.test', 'whatsapp' => '+5511999887766'])->save();
    $second = workflowPending();
    $worker->enqueue($first);
    $this->travel(1)->minute();
    $worker->enqueue($second);
    expect($worker->process())->toBe(2)->and($worker->process())->toBe(0);
    Mail::assertSentCount(1);
    Mail::assertSent(ApplicationSubmittedMail::class, function ($mail) use ($first) {
        expect($mail->count)->toBe(2)
            ->and($mail->queueUrl)->toBe('https://example.test/platform/applicants')
            ->and($mail->envelope()->subject)->toBe('2 candidatos submeteram candidaturas');
        $mail->assertSeeInText('2 candidatos submeteram candidaturas.');
        $mail->assertSeeInText('https://example.test/platform/applicants');
        // Only the count and the queue link: no names, contacts or per-application links.
        $mail->assertDontSeeInText('Test Candidate');
        $mail->assertDontSeeInText('ana@example.test');
        $mail->assertDontSeeInText('99988');
        $mail->assertDontSeeInText($first->id);

        return true;
    });
    expect(DB::table('application_notifications')->where('status', 'sent')->count())->toBe(2);
});

test('a single application is announced in the singular', function () {
    $worker = app(ApplicationNotifications::class);
    $worker->enqueue(workflowPending());
    expect($worker->process())->toBe(1);
    Mail::assertSent(ApplicationSubmittedMail::class, function ($mail) {
        expect($mail->envelope()->subject)->toBe('Um candidato submeteu uma candidatura');
        $mail->assertSeeInText('Um candidato submeteu uma candidatura.');

        return true;
    });
});

test('the summary is polled every five minutes after the configured time', function () {
    Artisan::call('schedule:list');
    expect(collect(explode('
', Artisan::output()))->first(fn ($line) => str_contains($line, 'applications:notifications')))
        ->toContain('*/5 * * * *');
});

test('the outbox waits until 09:00 and recovers a missed run later that morning', function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-24 08:59:00', 'America/Sao_Paulo'));
    $a = workflowPending();
    $worker = app(ApplicationNotifications::class);
    $worker->enqueue($a);

    expect($worker->process())->toBe(0);
    Mail::assertNothingSent();

    $this->travelTo(CarbonImmutable::parse('2026-12-24 09:07:00', 'America/Sao_Paulo'));
    expect($worker->process())->toBe(1)->and($worker->process())->toBe(0);
    Mail::assertSentCount(1);
});

test('the outbox sends at most one summary per day', function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-24 09:07:00', 'America/Sao_Paulo'));
    $worker = app(ApplicationNotifications::class);
    $first = workflowPending();
    $worker->enqueue($first);

    expect($worker->process())->toBe(1);

    $second = workflowPending();
    $worker->enqueue($second);
    expect($worker->process())->toBe(0);
    Mail::assertSentCount(1);
    expect(DB::table('application_notifications')->where('applicant_id', $second->id)->value('status'))->toBe('pending');
});

test('outbox defers pre-send failure and never repeats ambiguous delivery', function () {
    $a = workflowPending();
    $worker = app(ApplicationNotifications::class);
    $worker->enqueue($a);
    config(['applications.limits.mail_day' => 0]);
    // A quota refusal is not an attempt: the notification stays pending, with no attempt counted, and never fails for it.
    foreach (range(1, 12) as $run) {
        expect($worker->process())->toBe(0);
    }
    expect(DB::table('application_notifications')->where('applicant_id', $a->id)->first(['status', 'attempts']))
        ->toEqual((object) ['status' => 'pending', 'attempts' => 0]);
    config(['applications.limits.mail_day' => 100]);
    $sender = Mockery::mock(EmailSender::class);
    $sender->shouldReceive('sendReserved')->once()->andThrow(new RuntimeException('simulated ambiguous SMTP result'));
    $worker = new ApplicationNotifications(app(ApplicationRateLimiter::class), $sender);
    expect($worker->process())->toBe(0)->and($worker->process())->toBe(0);
    expect(DB::table('application_notifications')->where('applicant_id', $a->id)->value('status'))->toBe('unknown')
        ->and($a->refresh()->status)->toBe(ApplicantStatus::Pending);
});

test('draft without current privacy acceptance cannot write personal data', function () {
    $a = Applicant::factory()->draft()->create();
    $this->withCookie(ApplicantSessions::COOKIE, app(ApplicantSessions::class)->issue($a));
    $this->patchJson('/applications/steps/identification', ['application_id' => $a->id, 'revision' => $a->revision, 'first_name' => 'Test', 'last_name' => 'Candidate', 'whatsapp' => '+12025550123'])->assertUnprocessable();
    expect($a->refresh()->first_name)->toBeNull();
});

test('outbox puts the review queue in the link path when the frontend URL has a query or fragment', function (string $base, string $expected) {
    config(['app.frontend_url' => $base, 'mail.from.address' => 'notifications@example.test']);
    $a = workflowPending();
    $worker = app(ApplicationNotifications::class);
    $worker->enqueue($a);
    expect($worker->process())->toBe(1);
    Mail::assertSent(ApplicationSubmittedMail::class, fn ($mail) => $mail->queueUrl === $expected
        && parse_url($mail->queueUrl, PHP_URL_PATH) === parse_url($expected, PHP_URL_PATH));
})->with([
    'query and fragment' => ['http://example.test/platform?x=1#anchor', 'http://example.test/platform/applicants?x=1#anchor'],
    'trailing slash before the query' => ['https://example.test/platform/?x=1', 'https://example.test/platform/applicants?x=1'],
    'fragment only' => ['https://example.test/platform#top', 'https://example.test/platform/applicants#top'],
    'no path' => ['https://example.test', 'https://example.test/applicants'],
    'port and no path, with query' => ['http://localhost:5173?x=1', 'http://localhost:5173/applicants?x=1'],
]);

test('outbox builds development notification links from the shared frontend URL', function () {
    config(['app.frontend_url' => 'http://localhost:5173/gaydevs/platform/', 'mail.from.address' => 'notifications@example.test']);
    $a = workflowPending();
    $worker = app(ApplicationNotifications::class);
    $worker->enqueue($a);
    expect($worker->process())->toBe(1);
    Mail::assertSent(ApplicationSubmittedMail::class, fn ($mail) => $mail->queueUrl === 'http://localhost:5173/gaydevs/platform/applicants' && $mail->hasTo('notifications@example.test'));
});

test('outbox rejects a missing frontend URL', function (string $base) {
    config(['app.frontend_url' => $base]);
    $a = workflowPending();
    $worker = app(ApplicationNotifications::class);
    $worker->enqueue($a);
    expect($worker->process())->toBe(0);
    expect(DB::table('application_notifications')->where('applicant_id', $a->id)->value('status'))->toBe('pending');
    Mail::assertNothingSent();
})->with(['empty' => [''], 'bare slash' => ['/']]);

test('outbox in production waits while the mailer may fall back to the log', function () {
    config(['app.frontend_url' => 'https://example.test/platform', 'mail.from.address' => 'notifications@example.test', 'mail.default' => 'failover']);
    $a = workflowPending();
    $worker = app(ApplicationNotifications::class);
    $worker->enqueue($a);
    $original = app()->environment();
    app()->instance('env', 'production');
    try {
        expect($worker->process())->toBe(0);
    } finally {
        app()->instance('env', $original);
    }
    expect(DB::table('application_notifications')->where('applicant_id', $a->id)->value('status'))->toBe('pending');
    Mail::assertNothingSent();
});

test('whatsapp numbers are validated per country with libphonenumber and stored in E.164', function (string $input, ?string $expected) {
    $data = app(ApplicationData::class);
    if ($expected === null) {
        expect(fn () => $data->whatsapp(['whatsapp' => $input]))->toThrow(ValidationException::class);

        return;
    }
    expect($data->whatsapp(['whatsapp' => $input])['whatsapp'])->toBe($expected);
})->with([
    'brazilian mobile without DDI' => ['(11) 99988-7766', '+5511999887766'],
    'brazilian landline' => ['11 3265-4321', '+551132654321'],
    'brazil in international form' => ['+55 11 99988-7766', '+5511999887766'],
    'portugal' => ['+351 912 345 678', '+351912345678'],
    'united states' => ['+1 201 555 0123', '+12015550123'],
    'too short' => ['+55 11 1234', null],
    'brazilian number missing digits' => ['11 99988', null],
    'letters' => ['abc', null],
]);

test('an application decision whose reviewing credential ended is refused inside the transaction', function () {
    $a = workflowPending();
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $lifecycle = app(ApplicantLifecycle::class);

    expect(fn () => $lifecycle->approve($a, $admin, fn () => false))->toThrow(AccessDeniedHttpException::class)
        ->and(fn () => $lifecycle->reject($a, $admin, fn () => false))->toThrow(AccessDeniedHttpException::class);
    expect($a->fresh()->status)->toBe(ApplicantStatus::Pending);

    expect($lifecycle->approve($a, $admin, fn () => true))->toBeInstanceOf(User::class);
});

test('notes are refused when the credential ended after the route guards, and nothing is written', function () {
    $a = workflowPending();
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    // The route guards are the real ones: only the check made inside the write transaction sees an ended credential.
    $this->partialMock(AuthenticatedSessionManager::class, fn ($mock) => $mock->shouldReceive('credentialCheck')->once()->andReturn(fn () => false));
    $revision = $a->fresh()->revision;

    $this->actingAs($admin)->patchJson('/applications/'.$a->id.'/notes', ['revision' => $revision, 'admin_notes' => 'Internal note'])->assertForbidden();

    expect($a->fresh()->admin_notes)->toBeNull()
        ->and($a->fresh()->revision)->toBe($revision)
        ->and($a->events()->where('event_type', 'notes_updated')->count())->toBe(0);
});
