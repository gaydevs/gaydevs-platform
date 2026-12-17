<?php

use App\Enums\MemberType;
use App\Enums\OtpAttemptResult;
use App\Enums\OtpPurpose;
use App\Models\Applicant;
use App\Models\AuthenticatedSession;
use App\Models\OtpAttempt;
use App\Models\OtpRequest;
use App\Models\User;
use App\Models\VisitorObservation;
use App\Services\ApplicantLifecycle;
use App\Services\ApplicantSessions;
use App\Services\ApplicationData;
use Database\Seeders\ApplicantDemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

test('running the demo seeder again works after a demo application was approved, and keeps real accounts', function () {
    $original = app()->environment();
    app()->instance('env', 'local');
    try {
        $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
        $this->seed(ApplicantDemoSeeder::class);
        $member = app(ApplicantLifecycle::class)->approve(Applicant::query()->where('email', 'demo.cook@example.test')->sole(), $admin);

        $this->seed(ApplicantDemoSeeder::class);

        expect(User::query()->find($member->id))->toBeNull()
            ->and(User::query()->find($admin->id))->not->toBeNull()
            ->and(Applicant::query()->where('email', 'demo.cook@example.test')->sole()->status->value)->toBe('pending')
            ->and(Applicant::count())->toBe(11)
            // Submitted applications are of adults; one draft shows a minor stopped at the birth date.
            ->and(Applicant::query()->whereNotNull('submitted_at')->whereNull('birth_date')->count())->toBe(0)
            ->and(Applicant::query()->where('email', 'demo.menor@example.test')->sole()->current_step)->toBe('birth_date')
            ->and(app(ApplicationData::class)->isMinor(Applicant::query()->where('email', 'demo.menor@example.test')->sole()))->toBeTrue();
        // And it shows on the admin's "menores de 18" tab.
        $this->actingAs($admin)->getJson('/applications?status=minors')->assertOk()
            ->assertJsonPath('counts.minors', 1)->assertJsonPath('data.0.email', 'demo.menor@example.test');
    } finally {
        app()->instance('env', $original);
    }
});

test('running the demo seeder again works after QA left codes, attempts and sessions on demo records, and keeps the rest', function () {
    $original = app()->environment();
    app()->instance('env', 'local');
    try {
        $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
        $this->seed(ApplicantDemoSeeder::class);
        $draft = Applicant::query()->where('email', 'demo.sivan@example.test')->sole();
        $member = app(ApplicantLifecycle::class)->approve(Applicant::query()->where('email', 'demo.cook@example.test')->sole(), $admin);

        // A registration code for the draft, replaced by a second one that was tried and accepted.
        $first = OtpRequest::factory()->forApplicant($draft)->create();
        $second = OtpRequest::factory()->forApplicant($draft)->create();
        $first->update(['status' => 'superseded', 'superseded_by_id' => $second->id, 'superseded_at' => now()]);
        OtpAttempt::query()->create(['otp_request_id' => $second->id, 'matched_otp_request_id' => $second->id,
            'visitor_observation_id' => $second->visitor_observation_id, 'result' => OtpAttemptResult::Accepted, 'attempted_at' => now()]);
        // The draft's browser session and the requests it made.
        app(ApplicantSessions::class)->issue($draft);
        $applicantSession = DB::table('applicant_sessions')->where('applicant_id', $draft->id)->value('id');
        $shared = VisitorObservation::factory()->create(['applicant_session_id' => $applicantSession]);
        // The demo member signed in with a code and browsed.
        $login = OtpRequest::factory()->for($member)->create(['purpose' => OtpPurpose::Login]);
        OtpAttempt::query()->create(['otp_request_id' => $login->id, 'matched_otp_request_id' => $login->id, 'authenticated_user_id' => $member->id,
            'visitor_observation_id' => $login->visitor_observation_id, 'result' => OtpAttemptResult::Accepted, 'attempted_at' => now()]);
        $memberSession = AuthenticatedSession::factory()->for($member)->create();
        $browsing = VisitorObservation::factory()->create(['authenticated_session_id' => $memberSession->id]);
        DB::table('sessions')->insert(['id' => 'demo-member-session', 'user_id' => $member->id, 'payload' => '', 'last_activity' => time()]);
        DB::table('user_preferences')->insert(['user_id' => $member->id, 'settings' => '{}', 'created_at' => now(), 'updated_at' => now()]);
        // Someone else's code, which must stay.
        $unrelated = OtpRequest::factory()->for($admin)->create();

        $this->seed(ApplicantDemoSeeder::class);

        expect(User::query()->find($member->id))->toBeNull()
            ->and(OtpRequest::query()->whereKey([$first->id, $second->id, $login->id])->exists())->toBeFalse()
            ->and(OtpAttempt::query()->whereIn('otp_request_id', [$second->id, $login->id])->exists())->toBeFalse()
            ->and(DB::table('applicant_sessions')->where('id', $applicantSession)->exists())->toBeFalse()
            ->and(DB::table('authenticated_sessions')->where('id', $memberSession->id)->exists())->toBeFalse()
            ->and(DB::table('sessions')->where('id', 'demo-member-session')->exists())->toBeFalse()
            ->and(DB::table('user_preferences')->where('user_id', $member->id)->exists())->toBeFalse()
            // Request history stays, detached from the sessions that went away.
            ->and($shared->refresh()->applicant_session_id)->toBeNull()
            ->and($browsing->refresh()->authenticated_session_id)->toBeNull()
            ->and(OtpRequest::query()->whereKey($unrelated->id)->exists())->toBeTrue()
            ->and(User::query()->find($admin->id))->not->toBeNull()
            ->and(Applicant::query()->where('email', 'demo.sivan@example.test')->sole()->status->value)->toBe('draft');
    } finally {
        app()->instance('env', $original);
    }
});
