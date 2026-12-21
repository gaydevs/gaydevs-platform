<?php

namespace Database\Seeders;

use App\Models\User;
use App\Services\SmtpTransportStateStore;
use Database\Seeders\Concerns\RefusesOutsideLocal;
use Database\Seeders\Support\Clock;
use Database\Seeders\Support\LocalBrowser;
use Database\Seeders\Support\LogDevelopmentSeedJob;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * What the system leaves behind when people use it, produced by using it: every active member and administrator
 * signs in with the e-mailed code (visitors, visits, requests, codes, attempts, sessions), some of them again from
 * another browser or with a wrong code, and a few visit without signing in. The remaining tables belong to the
 * framework (queue, cache, tokens, mail state) and are filled through its own APIs. Seed traffic uses the browser
 * "gdev-dev-seed" and addresses of the documentation range 203.0.113.0/24, which is how running again replaces it.
 */
class DevelopmentActivitySeeder extends Seeder
{
    use RefusesOutsideLocal;

    /** Prefix of the change log events of the seed, which tells them apart when running again. */
    private const EVENT_PREFIX = 'dev-seed:';

    public function run(): void
    {
        $this->refuseOutsideLocal();
        LocalBrowser::duringSeed(fn () => $this->seed());
    }

    private function seed(): void
    {

        // Requests leave their trace in the session store: it has to outlive a request, as in a real .env.
        if (config('session.driver') === 'array') {
            throw new RuntimeException('DevelopmentActivitySeeder needs SESSION_DRIVER=database (or file), not array.');
        }
        LocalBrowser::forgetAll();
        $this->purge();

        $users = User::query()->where('status', User::STATUS_ACTIVE)->orderBy('created_at')->orderBy('email')->get();
        if ($users->isEmpty()) {
            throw new RuntimeException('DevelopmentActivitySeeder needs users: run DevelopmentUserSeeder first.');
        }

        // Everyone signs in before the first poll of the seed, one after the other.
        $start = now()->subDays(60);
        foreach ($users->values() as $index => $user) {
            Clock::during($start->addMinutes($index * 7), fn () => LocalBrowser::as($user));
        }

        // A second device for the first members, and a wrong code that was not accepted.
        Clock::during($start->addDays(3), function () use ($users): void {
            foreach ($users->take(3) as $user) {
                LocalBrowser::anonymous('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1 gdev-dev-seed')->signIn($user);
            }
            $browser = LocalBrowser::anonymous();
            $browser->get('/sanctum/csrf-cookie');
            $challenge = $browser->post('/auth/otp', ['user_id' => $users->last()->id]);
            $browser->send('POST', '/auth/verify', ['otp_request_id' => $challenge['otp_request_id'], 'code' => '000000'], [422]);
        });

        // People looking at the public pages without signing in (today: the texts are only published from their dates).
        $visitor = LocalBrowser::anonymous();
        foreach (['/ping', '/applications/config', '/applications/terms'] as $path) {
            $visitor->get($path);
        }

        // Preferences they changed themselves.
        Clock::during($start->addDays(5), function () use ($users): void {
            foreach ($users->skip(1)->take(3) as $user) {
                LocalBrowser::as($user)->post('/me/preferences/poll-suggestions/snooze', ['hours' => 8]);
            }
        });

        $this->changeMemberStatus($start->addDays(10));
        $this->framework($users->first());
    }

    /**
     * An administrator reactivates an inactive member and deactivates them again through the admin API, which leaves
     * two records in the change log and the member as before. The events are keyed so running again can replace them.
     */
    private function changeMemberStatus(Carbon $when): void
    {
        $admin = User::query()->where('email', 'marcelo.admin@diretoria.test')->sole();
        $member = User::query()->where('email', 'caio.inativo@qa.test')->sole();
        Clock::during($when, function () use ($admin, $member): void {
            $browser = LocalBrowser::as($admin);
            foreach ([[User::STATUS_ACTIVE, 'Reativado a pedido'], [User::STATUS_INACTIVE, 'Desativado de novo']] as $step => [$status, $reason]) {
                $version = $browser->get('/admin/users/'.$member->id)['user']['row_version'];
                $browser->patch('/admin/users/'.$member->id, [
                    'changes' => ['status' => $status], 'expected_version' => $version,
                    'event_key' => self::EVENT_PREFIX.$step, 'reason' => $reason,
                ]);
            }
        });
    }

    /** Queue, cache, tokens and mail state: written by the framework's and the application's own services. */
    private function framework(User $user): void
    {
        $this->purgeQueue();
        dispatch(new LogDevelopmentSeedJob)->onConnection('database');
        Bus::batch([new LogDevelopmentSeedJob])->name('dev-seed')->onConnection('database')->dispatch();
        app('queue.failer')->log('database', 'default', json_encode(['uuid' => (string) Str::uuid(), 'displayName' => LogDevelopmentSeedJob::class, 'job' => 'Illuminate\\Queue\\CallQueuedHandler@call', 'data' => ['commandName' => LogDevelopmentSeedJob::class]], JSON_THROW_ON_ERROR), new RuntimeException('Example of a failed job from the development seed.'));
        Cache::put('dev-seed-example', 'example', 60 * 60 * 24 * 30);
        Cache::lock('dev-seed-example-lock', 60 * 60 * 24 * 30)->get();

        $user->createToken('dev-seed');
        $mailer = config('mail.default');
        config(['mail.default' => 'smtp']);
        try {
            app(SmtpTransportStateStore::class)->recordAccepted();
        } finally {
            config(['mail.default' => $mailer]);
        }
    }

    private function purgeQueue(): void
    {
        DB::table('jobs')->where('payload', 'like', '%LogDevelopmentSeedJob%')->delete();
        DB::table('job_batches')->where('name', 'dev-seed')->delete();
        DB::table('failed_jobs')->where('payload', 'like', '%LogDevelopmentSeedJob%')->delete();
        DB::table('cache_locks')->where('key', 'like', '%dev-seed-example-lock')->delete();
        DB::table('personal_access_tokens')->where('name', 'dev-seed')->delete();
    }

    /** Removes what an earlier run left: requests of the seed browser, the codes, attempts and sessions tied to them. */
    private function purge(): void
    {
        DB::transaction(function (): void {
            // The change log points to the requests below; the query builder is how a seed removes its own records.
            DB::table('user_change_logs')->where('event_key', 'like', self::EVENT_PREFIX.'%')->delete();
            // The seed browser is told apart by its user agent; the candidate pages record none, so a visit counts as the
            // seed's when any of its requests carries it, and then all of its requests go.
            $seedVisits = DB::table('visitor_observations')->where('user_agent', 'like', '%gdev-dev-seed%')->pluck('visit_id')->unique();
            $observations = DB::table('visitor_observations')->whereIn('visit_id', $seedVisits)->pluck('id');
            if ($observations->isEmpty()) {
                return;
            }
            $sessions = DB::table('visitor_observations')->whereIn('id', $observations)->whereNotNull('authenticated_session_id')->pluck('authenticated_session_id')->unique();
            $members = DB::table('authenticated_sessions')->whereIn('id', $sessions)->pluck('user_id')->unique();
            $visits = DB::table('visitor_observations')->whereIn('id', $observations)->pluck('visit_id')->unique();
            $codes = DB::table('otp_requests')->whereIn('visitor_observation_id', $observations)->pluck('id');
            foreach ($observations->chunk(500) as $chunk) {
                DB::table('otp_attempts')->whereIn('visitor_observation_id', $chunk)->delete();
            }
            DB::table('otp_attempts')->whereIn('otp_request_id', $codes)->orWhereIn('matched_otp_request_id', $codes)->delete();
            // Also codes asked by hand that a seed code replaced: they point to a row about to be removed.
            DB::table('otp_requests')->whereIn('id', $codes)->orWhereIn('superseded_by_id', $codes)->update(['superseded_by_id' => null]);
            DB::table('otp_requests')->whereIn('id', $codes)->delete();
            DB::table('visitor_observations')->whereIn('id', $observations)->delete();
            DB::table('authenticated_sessions')->whereIn('id', $sessions)->delete();
            DB::table('sessions')->where('ip_address', 'like', '203.0.113.%')->delete();
            $visitors = DB::table('visits')->whereIn('id', $visits)->pluck('visitor_id')->unique();
            DB::table('visits')->whereIn('id', $visits)->delete();
            DB::table('visitors')->whereIn('id', $visitors)->delete();
            $addresses = DB::table('ip_addresses')->where('ip', 'like', '203.0.113.%')->pluck('id');
            DB::table('ip_geolocations')->whereIn('ip_address_id', $addresses)->delete();
            DB::table('ip_addresses')->whereIn('id', $addresses)->delete();
            // Only the seed's own people: the preferences of any other local account are that person's, not the seed's.
            $fixtures = DB::table('users')->whereIn('id', $members)
                ->where(fn ($query) => $query->whereIn('email', array_column(DevelopmentUserSeeder::USERS, 1))->orWhere('email', 'like', 'demo.%@example.test'))
                ->pluck('id');
            DB::table('user_preferences')->whereIn('user_id', $fixtures)->delete();
        });
    }
}
