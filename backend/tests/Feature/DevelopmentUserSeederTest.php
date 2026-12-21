<?php

use App\Models\User;
use Database\Seeders\DevelopmentUserSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('the local database seeder creates deterministic development users idempotently', function () {
    $this->app->instance('env', 'local');
    config()->set('development.seed_enabled', true);

    $this->seed(DevelopmentUserSeeder::class);
    $this->seed(DevelopmentUserSeeder::class);

    $domains = User::query()->pluck('email')
        ->map(fn (string $email): string => str($email)->after('@')->toString())
        ->unique();

    expect(User::query()->count())->toBe(20)
        ->and($domains)->toHaveCount(20)
        ->and(User::query()->where('member_type', 'admin')->pluck('email')->sort()->values()->all())->toBe(['admin.gdev@admin.test', 'marcelo.admin@diretoria.test', 'ricardo.admin@gestao.test', 'sergio.admin@comunidade.test'])
        ->and(User::query()->where('email', 'alex.dev@frontend.test')->sole()->status)
        ->toBe(User::STATUS_ACTIVE)
        ->and(User::query()->where('email', 'bruno.backend@backend.test')->sole()->status)
        ->toBe(User::STATUS_ACTIVE)
        ->and(User::query()->where('email', 'caio.inativo@qa.test')->sole()->status)
        ->toBe(User::STATUS_INACTIVE);
});

test('the development user seeder refuses to populate production', function () {
    $this->app->instance('env', 'production');
    config()->set('development.seed_enabled', true);

    expect(fn () => $this->artisan('db:seed', ['--class' => DevelopmentUserSeeder::class, '--force' => true])->run())
        ->toThrow(RuntimeException::class, 'only runs in the local environment')
        ->and(User::query()->count())->toBe(0);
});
