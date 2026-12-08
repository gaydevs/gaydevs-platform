<?php

use App\Enums\MemberType;
use App\Models\Applicant;
use App\Models\User;
use App\Services\ApplicantLifecycle;
use App\Services\ApplicationData;
use Database\Seeders\ApplicantDemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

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
