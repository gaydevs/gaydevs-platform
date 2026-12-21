<?php

use App\Enums\ApplicantStatus;
use App\Enums\MemberType;
use App\Enums\PollVoteCancellationReason;
use App\Models\Applicant;
use App\Models\ApplicantConsent;
use App\Models\Poll;
use App\Models\PollVote;
use App\Models\User;
use App\Models\UserChangeLog;
use App\Services\ApplicationTerms;
use Database\Seeders\ApplicantDemoSeeder;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\DevelopmentActivitySeeder;
use Database\Seeders\DevelopmentPollSeeder;
use Database\Seeders\DevelopmentUserSeeder;
use Database\Seeders\Support\LocalBrowser;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

/** Runs the callback as the local environment with the development seed on. */
function asLocalEnvironment(Closure $callback): void
{
    $original = app()->environment();
    app()->instance('env', 'local');
    config()->set('development.seed_enabled', true);
    // As in a local .env: sessions and cache in the database, so what the seed does through the app is stored.
    config()->set('session.driver', 'database');
    config()->set('cache.default', 'database');
    try {
        $callback();
    } finally {
        LocalBrowser::forgetAll();
        app()->instance('env', $original);
    }
}

/** @return array<string, int> row count of each table */
function tableCounts(): array
{
    return collect(Schema::getTableListing(schemaQualified: false))->mapWithKeys(fn (string $table): array => [$table => DB::table($table)->count()])->all();
}

test('every development seeder refuses to run outside the local environment', function (string $environment, string $seeder) {
    $original = app()->environment();
    app()->instance('env', $environment);
    config()->set('development.seed_enabled', true);
    try {
        // Called directly: `db:seed` itself stops to ask for confirmation in production, which would hide this guard.
        expect(fn () => $this->app->make($seeder)->setContainer($this->app)->__invoke())
            ->toThrow(RuntimeException::class, 'only runs in the local environment');
    } finally {
        app()->instance('env', $original);
    }

    expect(User::count())->toBe(0)->and(Applicant::count())->toBe(0)->and(Poll::count())->toBe(0);
})->with(['production', 'staging', 'testing'])->with([
    DatabaseSeeder::class, DevelopmentUserSeeder::class, ApplicantDemoSeeder::class, DevelopmentActivitySeeder::class, DevelopmentPollSeeder::class,
]);

// Seeding goes through the application's routes, so it takes a while: one run (and one repeat) serves all the checks.
test('the default seed builds the whole local environment, fills every table, and running it again replaces the data without duplicating it', function () {
    asLocalEnvironment(function () {
        $this->seed(DatabaseSeeder::class);
        $first = tableCounts();

        // Every table has data. The queue and cache tables are the framework's, filled through its own services.
        expect(collect($first)->filter(fn (int $rows) => $rows === 0)->keys()->all())->toBe([]);

        // People of every kind: administrators and members, active or not, and the ones that came from an application.
        $people = function () {

            $admin = User::query()->where('email', 'marcelo.admin@diretoria.test')->sole();
            expect($admin->name)->toBe('Marcelo Duarte')->and($admin->member_type)->toBe(MemberType::ADMIN)->and($admin->status)->toBe(User::STATUS_ACTIVE);
            foreach ([MemberType::ADMIN, MemberType::MEMBER] as $type) {
                foreach ([User::STATUS_ACTIVE, User::STATUS_INACTIVE] as $status) {
                    expect(User::query()->where('member_type', $type)->where('status', $status)->count())->toBeGreaterThan(0, "{$type->value} {$status}");
                }
            }
            // Approving an application is what creates a member from it.
            $fromApplication = User::query()->whereNotNull('applicant_id')->get();
            expect($fromApplication)->toHaveCount(3)
                ->and($fromApplication->every(fn (User $user) => $user->applicant->status === ApplicantStatus::Approved && $user->applicant->reviewed_by !== null))->toBeTrue();
            // Every active person signed in at least once, through the e-mailed code.
            expect(User::query()->where('status', User::STATUS_ACTIVE)->whereDoesntHave('authenticatedSessions')->count())->toBe(0)
                ->and(DB::table('otp_attempts')->where('result', 'accepted')->count())->toBeGreaterThanOrEqual(User::query()->where('status', User::STATUS_ACTIVE)->count());
        };
        // An administrator reactivated an inactive member and deactivated them again, through the admin API.
        $changes = function () {
            $member = User::query()->where('email', 'caio.inativo@qa.test')->sole();
            expect($member->status)->toBe(User::STATUS_INACTIVE)
                ->and(UserChangeLog::query()->where('user_id', $member->id)->orderBy('id')->pluck('new_value')->all())->toBe(['active', 'inactive'])
                ->and(UserChangeLog::query()->where('actor_user_id', User::query()->where('email', 'marcelo.admin@diretoria.test')->value('id'))->count())->toBe(2);
        };
        // Applications in every state, and data in every tab for the administrator.
        $applications = function () {

            foreach (ApplicantStatus::cases() as $status) {
                expect(Applicant::query()->where('status', $status)->count())->toBeGreaterThan(0, $status->value);
            }
            $admin = User::query()->where('email', 'marcelo.admin@diretoria.test')->sole();
            $this->actingAs($admin);
            $counts = $this->getJson('/applications')->json('counts');
            foreach (['pending', 'draft', 'approved', 'rejected', 'minors', 'others'] as $tab) {
                expect($counts[$tab])->toBeGreaterThan(1, $tab);
                $this->getJson('/applications?status='.$tab)->assertOk()->assertJsonPath('status', $tab);
            }
            // The decisions were made by an administrator, through the service.
            expect(Applicant::query()->whereIn('status', [ApplicantStatus::Approved, ApplicantStatus::Rejected])->whereNull('reviewed_by')->count())->toBe(0);
        };
        $terms = function () {
            $terms = app(ApplicationTerms::class);

            expect($terms->synchronized())->toBeTrue();
            $outdated = [];
            foreach (Applicant::query()->with('consents')->get() as $applicant) {
                // The latest acceptance of each statement is the one that counts.
                foreach ($applicant->consents->sortBy('accepted_at')->groupBy('consent_key') as $key => $accepted) {
                    if ($accepted->last()->version !== $terms->versionFor($key)) {
                        $outdated[] = $applicant->email.':'.$key;
                    }
                }
            }

            expect($outdated)->toBe([]);
            // The earlier acceptance of an old privacy notice is kept as history for the applicant who read the new one.
            expect(ApplicantConsent::query()->where('consent_key', 'personal_data')->get()
                ->filter(fn (ApplicantConsent $consent) => $consent->version !== $terms->versionFor('personal_data'))->count())->toBe(1);
        };
        // Polls of every kind, open and closed, with the votes people cast, changed and withdrew.
        $polls = function () {

            $polls = Poll::query()->get();
            // Single or multiple choice, with fixed options or open to suggestions, open or closed.
            $kinds = $polls->filter(fn (Poll $poll) => $poll->started_at === null)->map(fn (Poll $poll): string => implode('-', [
                $poll->allow_multiple ? 'multiple' : 'single', $poll->allow_new_options ? 'new' : 'fixed', $poll->isClosed() ? 'closed' : 'open',
            ]))->sort()->values()->all();
            expect($kinds)->toBe(['multiple-fixed-closed', 'multiple-fixed-open', 'multiple-new-closed', 'multiple-new-open', 'single-fixed-closed', 'single-fixed-open', 'single-new-closed', 'single-new-open'])
                ->and($polls)->toHaveCount(9);

            $admins = User::query()->where('member_type', MemberType::ADMIN)->pluck('id');
            expect($polls->every(fn (Poll $poll) => $admins->contains($poll->created_by_user_id)))->toBeTrue()
                ->and($polls->filter->isClosed()->every(fn (Poll $poll) => $admins->contains($poll->closed_by_user_id)))->toBeTrue();
            // Every poll has votes, in every state a vote has, with the reason of each cancellation.
            foreach ($polls as $poll) {
                expect($poll->votes()->where('status', PollVote::STATUS_ACTIVE)->count())->toBeGreaterThan(0, $poll->question);
            }
            foreach ([PollVoteCancellationReason::REPLACED, PollVoteCancellationReason::WITHDRAWN, PollVoteCancellationReason::OPTION_HIDDEN] as $reason) {
                expect(PollVote::query()->where('cancellation_reason', $reason)->count())->toBeGreaterThan(0, $reason->value);
            }
            expect(PollVote::query()->where('status', PollVote::STATUS_CANCELED)->whereNull('cancellation_reason')->count())->toBe(0)
                ->and(PollVote::query()->whereNull('user_id')->count())->toBeGreaterThan(0)
                // Someone voted again after withdrawing.
                ->and(PollVote::query()->whereNotNull('user_id')->where('status', PollVote::STATUS_ACTIVE)
                    ->whereExists(fn ($query) => $query->select(DB::raw(1))->from('poll_votes as earlier')
                        ->whereColumn('earlier.poll_id', 'poll_votes.poll_id')->whereColumn('earlier.user_id', 'poll_votes.user_id')
                        ->whereColumn('earlier.poll_option_id', 'poll_votes.poll_option_id')->where('earlier.status', PollVote::STATUS_CANCELED))->count())->toBeGreaterThan(0);

            // Suggested options exist, some taken back by who suggested them, and one hidden by an administrator.
            expect(DB::table('poll_options')->whereIn('created_by_user_id', User::query()->where('member_type', MemberType::MEMBER)->pluck('id'))->count())->toBeGreaterThan(0)
                ->and(DB::table('poll_options')->whereNotNull('hidden_at')->whereIn('hidden_by_user_id', $admins)->count())->toBe(1)
                ->and(DB::table('poll_options')->whereNotNull('hidden_at')->whereNotIn('hidden_by_user_id', $admins)->count())->toBe(2)
                // Single choice polls never hold two active votes of one member, and no active vote is for a hidden option.
                ->and(PollVote::query()->where('status', PollVote::STATUS_ACTIVE)->whereNotNull('user_id')->whereIn('poll_id', $polls->where('allow_multiple', false)->pluck('id'))
                    ->select('poll_id', 'user_id')->groupBy('poll_id', 'user_id')->havingRaw('count(*) > 1')->get())->toHaveCount(0)
                ->and(PollVote::query()->where('status', PollVote::STATUS_ACTIVE)->whereIn('poll_option_id', DB::table('poll_options')->whereNotNull('hidden_at')->pluck('id'))->exists())->toBeFalse();

            // The seeded polls are served by the polls API like real ones.
            $this->actingAs(User::query()->where('status', User::STATUS_ACTIVE)->where('member_type', MemberType::MEMBER)->first());
            $this->getJson('/polls?limit=20')->assertOk();
        };
        $this->seed(DatabaseSeeder::class);
        $second = tableCounts();
        // Nothing grows: people, applications, polls, votes, sessions, codes and visits are replaced, not added.
        $replaced = ['users', 'applicants', 'applicant_consents', 'applicant_events', 'applicant_sessions', 'polls', 'poll_options', 'poll_votes', 'authenticated_sessions',
            'otp_requests', 'otp_attempts', 'user_change_logs', 'visitor_observations', 'visits', 'visitors', 'ip_addresses', 'jobs', 'job_batches', 'failed_jobs', 'personal_access_tokens', 'smtp_transport_states'];
        expect(Arr::only($second, $replaced))->toBe(Arr::only($first, $replaced));
        foreach ([$people, $changes, $applications, $terms, $polls] as $check) {
            $check();
        }
    });
});

test('the fixed fictitious administrators carry the base, with one of them inactive', function () {
    asLocalEnvironment(function () {
        $this->seed(DevelopmentUserSeeder::class);

        expect(User::query()->where('member_type', MemberType::ADMIN)->where('status', User::STATUS_ACTIVE)->pluck('email')->sort()->values()->all())
            ->toBe(['admin.gdev@admin.test', 'marcelo.admin@diretoria.test', 'ricardo.admin@gestao.test'])
            ->and(User::query()->where('email', 'sergio.admin@comunidade.test')->sole()->status)->toBe(User::STATUS_INACTIVE);
    });
});

test('the seed signs in even with the real rate limits used up, and leaves their counters as they were', function () {
    asLocalEnvironment(function () {
        $this->seed(DevelopmentUserSeeder::class);
        // What restarts and manual sign-ins leave behind: the quotas of a person, of a seed address and of everyone, all used up.
        $keys = [
            'otp-request:user:'.User::query()->where('email', 'marcelo.admin@diretoria.test')->value('id'),
            'otp-request:ip:203.0.113.11',
            'otp-request:global',
        ];
        foreach ($keys as $key) {
            RateLimiter::increment($key, 3600, 1000);
        }
        $limiter = app(Illuminate\Cache\RateLimiter::class);

        $this->seed(DevelopmentActivitySeeder::class);
        $this->seed(DevelopmentPollSeeder::class);

        expect(app(Illuminate\Cache\RateLimiter::class))->toBe($limiter)
            ->and(array_map(RateLimiter::attempts(...), $keys))->toBe([1000, 1000, 1000]);
    });
});

test('the seed hands no code to the configured mailer', function () {
    asLocalEnvironment(function () {
        $this->seed(DevelopmentUserSeeder::class);
        // A mail server that refuses every connection: a single real send would stop the seed.
        config(['mail.default' => 'smtp', 'mail.mailers.smtp.host' => '127.0.0.1', 'mail.mailers.smtp.port' => 1]);

        $this->seed(DevelopmentActivitySeeder::class);
        $this->seed(DevelopmentPollSeeder::class);

        expect(config('mail.default'))->toBe('smtp');
    });
});

test('seeding again works after someone asked for a code that the seed then replaced', function () {
    asLocalEnvironment(function () {
        $this->seed(DevelopmentUserSeeder::class);
        $user = User::query()->where('email', 'marcelo.admin@diretoria.test')->sole();
        // A code asked by hand and never typed: the next seed supersedes it with one of its own.
        $browser = new LocalBrowser('198.51.100.7', 'a person');
        $browser->get('/sanctum/csrf-cookie');
        $manual = $browser->post('/auth/otp', ['user_id' => $user->id])['otp_request_id'];

        $this->seed(DevelopmentActivitySeeder::class);
        $this->seed(DevelopmentActivitySeeder::class);

        expect(DB::table('otp_requests')->where('id', $manual)->exists())->toBeTrue();
    });
});

test('seeding polls again replaces only the seed polls and keeps any other', function () {
    asLocalEnvironment(function () {
        $this->seed(DevelopmentUserSeeder::class);
        $admin = User::query()->where('email', 'marcelo.admin@diretoria.test')->sole();
        $other = Poll::query()->create(['created_by_user_id' => $admin->id, 'question' => 'enquete manual', 'slug' => 'enquete-manual']);

        $this->seed(DevelopmentPollSeeder::class);
        $this->seed(DevelopmentPollSeeder::class);

        expect(Poll::count())->toBe(10)->and(Poll::query()->find($other->id))->not->toBeNull();
    });
});

test('the legacy poll gets another slug when a poll made by hand already holds its own', function () {
    asLocalEnvironment(function () {
        $this->seed(DevelopmentUserSeeder::class);
        $admin = User::query()->where('email', 'marcelo.admin@diretoria.test')->sole();
        $manual = Poll::query()->create(['created_by_user_id' => $admin->id, 'question' => 'outra enquete', 'slug' => 'qual-linguagem-de-programacao-voce-mais-usa']);

        $this->seed(DevelopmentPollSeeder::class);

        $legacy = Poll::query()->where('question', 'like', 'qual linguagem de programação você mais usa%')->sole();
        expect($legacy->slug)->not->toBe($manual->slug)->and(Poll::query()->find($manual->id))->not->toBeNull()
            ->and($legacy->options()->get()->every(fn ($option) => $option->created_at->lt(now()->subDays(80))))->toBeTrue();
    });
});

test('the polls seeder needs an administrator and members', function () {
    asLocalEnvironment(function () {
        expect(fn () => $this->seed(DevelopmentPollSeeder::class))->toThrow(RuntimeException::class, 'needs an administrator');

        User::query()->create(['email' => 'so.admin@example.test', 'name' => 'Admin Sozinho', 'status' => User::STATUS_ACTIVE, 'member_type' => MemberType::ADMIN]);

        expect(fn () => $this->seed(DevelopmentPollSeeder::class))->toThrow(RuntimeException::class, 'at least 8 active members');
    });
});

test('with the development seed switched off the default seed creates nothing', function () {
    asLocalEnvironment(function () {
        config()->set('development.seed_enabled', false);

        $this->seed(DatabaseSeeder::class);

        expect(User::count())->toBe(0);
    });
});
