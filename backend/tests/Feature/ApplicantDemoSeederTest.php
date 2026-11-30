<?php

use App\Enums\MemberType;
use App\Models\Applicant;
use App\Models\User;
use App\Services\ApplicantLifecycle;
use Database\Seeders\ApplicantDemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('running the demo seeder again works after a demo application was approved, and keeps real accounts', function () {
    $original = app()->environment();
    app()->instance('env', 'local');
    try {
        $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
        $this->seed(ApplicantDemoSeeder::class);
        $member = app(ApplicantLifecycle::class)->approve(Applicant::query()->where('email', 'demo.caio@example.test')->sole(), $admin);

        $this->seed(ApplicantDemoSeeder::class);

        expect(User::query()->find($member->id))->toBeNull()
            ->and(User::query()->find($admin->id))->not->toBeNull()
            ->and(Applicant::query()->where('email', 'demo.caio@example.test')->sole()->status->value)->toBe('pending')
            ->and(Applicant::count())->toBe(10);
    } finally {
        app()->instance('env', $original);
    }
});
