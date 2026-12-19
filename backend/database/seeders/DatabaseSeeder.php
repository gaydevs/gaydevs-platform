<?php

namespace Database\Seeders;

use Database\Seeders\Concerns\RefusesOutsideLocal;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

/**
 * The whole local environment in one command: `php artisan migrate:fresh --seed`. Development only; the order matters
 * (administrators first: they review the demo applications and create the polls; people sign in before the polls).
 */
class DatabaseSeeder extends Seeder
{
    use RefusesOutsideLocal, WithoutModelEvents;

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        $this->refuseOutsideLocal();

        if (! config('development.seed_enabled')) {
            return;
        }

        $this->call([
            DevelopmentAdminSeeder::class,
            DevelopmentUserSeeder::class,
            ApplicantDemoSeeder::class,
            DevelopmentActivitySeeder::class,
            DevelopmentPollSeeder::class,
        ]);
    }
}
