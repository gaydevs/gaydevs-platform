<?php

namespace Database\Seeders;

use App\Enums\ApplicantStatus;
use App\Enums\MemberType;
use App\Models\Applicant;
use App\Models\User;
use App\Services\ApplicationTerms;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Local demo data for the admin area (/applicants): applications in every tab and the states that never show there.
 * Run with `php artisan db:seed --class=ApplicantDemoSeeder`; running again replaces the previous demo data.
 *
 * The names are of publicly out gay people, except the minor's, which is made up. Everything else is made up too
 *
 * (birth dates, e-mails demo.*@example.test, profile handles with "demo-gaydevs", phone numbers that do not exist). Refuses to run outside the local environment.
 */
class ApplicantDemoSeeder extends Seeder
{
    private const EMAIL_PATTERN = 'demo.%@example.test';

    public function __construct(private ApplicationTerms $terms) {}

    public function run(): void
    {
        if (! app()->environment('local')) {
            throw new RuntimeException('ApplicantDemoSeeder only runs in the local environment.');
        }
        $this->clear();
        $now = CarbonImmutable::now();
        $admin = User::query()->where('member_type', MemberType::ADMIN)->orderBy('created_at')->first();

        // Pending, sent 2 days ago: opened and read the privacy notice to the end, did not open the proposal; e-mail sent.
        $turing = $this->applicant('demo.turing@example.test', ApplicantStatus::Pending, 'ready', $now->subDays(2)->subHours(3), [
            'first_name' => 'Alan', 'last_name' => 'Turing', 'birth_date' => '1991-06-23', 'whatsapp' => '+5511900000001',
            'linkedin' => 'https://www.linkedin.com/in/demo-gaydevs-turing', 'github' => 'https://github.com/demo-gaydevs-turing',
            'referral_source' => 'amigo', 'collaboration_interest' => true, 'collaboration_community' => true,
            'collaboration_platform' => false, 'collaboration_other' => 'posso ajudar com design',
            'submitted_at' => $now->subDays(2),
        ]);
        $this->entryConsents($turing, $now->subDays(2)->subHours(3)->subMinutes(2), privacyRead: 100, proposalRead: null);
        $this->termsConsents($turing, $now->subDays(2)->subMinutes(4), rulesRead: 100);
        $this->notification($turing, 'sent', $now->subDays(2));

        // Pending, sent 3 hours ago: no GitHub (confirmed), number from Portugal. The privacy notice changed version
        // while filling in: the old version was read up to 40%, the new one again (both show in the record).
        $cook = $this->applicant('demo.cook@example.test', ApplicantStatus::Pending, 'ready', $now->subHours(5), [
            'first_name' => 'Tim', 'last_name' => 'Cook', 'birth_date' => '1985-11-01', 'whatsapp' => '+351900000002',
            'linkedin' => 'https://www.linkedin.com/in/demo-gaydevs-cook', 'instagram' => 'https://instagram.com/demo.gaydevs.cook',
            'github_skip_confirmed_at' => $now->subHours(4), 'referral_source' => 'instagram', 'collaboration_interest' => false,
            'collaboration_community' => false, 'collaboration_platform' => false, 'submitted_at' => $now->subHours(3),
        ]);
        $this->consent($cook, 'personal_data', '2026-11-27-draft-4', $now->subHours(5)->subMinutes(3), opened: true, scroll: 40);
        $this->consent($cook, 'community', $this->terms->versionFor('community'), $now->subHours(5)->subMinutes(3), opened: true, scroll: 75);
        $this->consent($cook, 'personal_data', $this->terms->versionFor('personal_data'), $now->subHours(3)->subMinutes(20), opened: true, scroll: 100);
        $this->termsConsents($cook, $now->subHours(3)->subMinutes(2));
        $this->notification($cook, 'pending', $now->subHours(3));

        // Pending for 6 days, with saved notes; the admin e-mail could not be confirmed.
        $hall = $this->applicant('demo.hall@example.test', ApplicantStatus::Pending, 'ready', $now->subDays(6)->subHours(1), [
            'first_name' => 'Jon', 'last_name' => 'Maddog Hall', 'birth_date' => '1970-02-19', 'whatsapp' => '+5521900000003',
            'linkedin' => 'https://www.linkedin.com/in/demo-gaydevs-hall', 'github' => 'https://github.com/demo-gaydevs-hall',
            'referral_source' => 'evento gaydevs', 'collaboration_interest' => true, 'collaboration_community' => false,
            'collaboration_platform' => true, 'submitted_at' => $now->subDays(6), 'admin_notes' => 'Pedi o GitHub atualizado pelo zap.',
        ]);
        $this->entryConsents($hall, $now->subDays(6)->subHours(1)->subMinutes(1), privacyRead: 15, proposalRead: 100);
        $this->termsConsents($hall, $now->subDays(6)->subMinutes(3), rulesRead: 70);
        $this->notification($hall, 'unknown', $now->subDays(6));

        // In progress: stopped at the profiles step yesterday.
        $gustavo = $this->applicant('demo.gustavo@example.test', ApplicantStatus::Draft, 'profiles', $now->subDays(1)->subHours(2), [
            'first_name' => 'Paulo', 'last_name' => 'Gustavo', 'birth_date' => '1998-10-30', 'whatsapp' => '+5521900000004',
        ], updatedAt: $now->subDays(1));
        $this->entryConsents($gustavo, $now->subDays(1)->subHours(2)->subMinutes(1), privacyRead: null, proposalRead: null);

        // In progress: confirmed the e-mail 20 minutes ago and has not typed the name yet.
        $sivan = $this->applicant('demo.sivan@example.test', ApplicantStatus::Draft, 'identification', $now->subMinutes(20), [], updatedAt: $now->subMinutes(20));
        $this->entryConsents($sivan, $now->subMinutes(21), privacyRead: 60, proposalRead: null);

        // In progress: a minor stopped at the birth date an hour ago (16 years old). Made-up name: not a real person.
        $minor = $this->applicant('demo.menor@example.test', ApplicantStatus::Draft, 'birth_date', $now->subHours(2), [
            'first_name' => 'Caio', 'last_name' => 'Demo', 'birth_date' => $now->subYears(16)->subMonths(3)->toDateString(),
        ], updatedAt: $now->subHour());
        $this->entryConsents($minor, $now->subHours(2)->subMinutes(1), privacyRead: 100, proposalRead: 100);
        $minor->events()->create(['event_key' => 'demo:minor_blocked', 'event_type' => 'minor_blocked', 'step' => 'birth_date', 'occurred_at' => $now->subHour()]);

        // Approved yesterday, with notes.
        $martin = $this->applicant('demo.martin@example.test', ApplicantStatus::Approved, 'submitted', $now->subDays(4), [
            'first_name' => 'Ricky', 'last_name' => 'Martin', 'birth_date' => '1994-12-24', 'whatsapp' => '+5511900000006',
            'linkedin' => 'https://www.linkedin.com/in/demo-gaydevs-martin', 'github' => 'https://github.com/demo-gaydevs-martin',
            'referral_source' => 'linkedin', 'collaboration_interest' => true, 'collaboration_community' => true,
            'collaboration_platform' => true, 'submitted_at' => $now->subDays(3), 'admin_notes' => 'Conversamos no zap, gente boa.',
            'reviewed_at' => $now->subDay(), 'reviewed_by' => $admin?->id,
        ]);
        $this->entryConsents($martin, $now->subDays(4)->subMinutes(1), privacyRead: 100, proposalRead: 100);
        $this->termsConsents($martin, $now->subDays(3)->subMinutes(5), rulesRead: 100);
        $this->notification($martin, 'sent', $now->subDays(3));

        // Rejected 4 days ago, with notes.
        $john = $this->applicant('demo.john@example.test', ApplicantStatus::Rejected, 'submitted', $now->subDays(8), [
            'first_name' => 'Elton', 'last_name' => 'John', 'birth_date' => '1988-03-25', 'whatsapp' => '+5541900000007',
            'linkedin' => 'https://www.linkedin.com/in/demo-gaydevs-john', 'github_skip_confirmed_at' => $now->subDays(7),
            'referral_source' => 'google', 'collaboration_interest' => false, 'submitted_at' => $now->subDays(7),
            'admin_notes' => 'Exemplo de recusa para teste.', 'reviewed_at' => $now->subDays(4), 'reviewed_by' => $admin?->id,
        ]);
        $this->entryConsents($john, $now->subDays(8)->subMinutes(1), privacyRead: null, proposalRead: null);
        $this->termsConsents($john, $now->subDays(7)->subMinutes(2));
        $this->notification($john, 'sent', $now->subDays(7));

        // Never shown in the admin area: they did not prove the e-mail.
        $this->applicant('demo.milk@example.test', ApplicantStatus::Unverified, 'email', $now->subMinutes(8), [], verified: false);
        $this->applicant('demo.mckellen@example.test', ApplicantStatus::Abandoned, 'email', $now->subHours(2), [], verified: false);
        $this->applicant('demo.harris@example.test', ApplicantStatus::RateLimited, 'email', $now->subHours(1), [], verified: false);
    }

    private function clear(): void
    {
        $ids = Applicant::query()->where('email', 'like', self::EMAIL_PATTERN)->pluck('id');
        DB::transaction(function () use ($ids): void {
            // Approving a demo application during QA creates a demo member, which goes with it. QA also leaves codes,
            // attempts and sessions on demo records; they go first, in foreign-key order. Request history
            // (visitor_observations) stays, detached from the sessions that go away.
            $members = User::query()->whereIn('applicant_id', $ids)->where('email', 'like', self::EMAIL_PATTERN)->pluck('id');
            $codes = DB::table('otp_requests')->whereIn('applicant_id', $ids)->orWhereIn('user_id', $members)->pluck('id');
            DB::table('otp_attempts')->whereIn('otp_request_id', $codes)->orWhereIn('matched_otp_request_id', $codes)
                ->orWhereIn('authenticated_user_id', $members)->delete();
            DB::table('otp_requests')->whereIn('id', $codes)->update(['superseded_by_id' => null]);
            DB::table('otp_requests')->whereIn('id', $codes)->delete();
            $applicantSessions = DB::table('applicant_sessions')->whereIn('applicant_id', $ids)->pluck('id');
            DB::table('visitor_observations')->whereIn('applicant_session_id', $applicantSessions)->update(['applicant_session_id' => null]);
            $memberSessions = DB::table('authenticated_sessions')->whereIn('user_id', $members)->pluck('id');
            DB::table('visitor_observations')->whereIn('authenticated_session_id', $memberSessions)->update(['authenticated_session_id' => null]);
            DB::table('authenticated_sessions')->whereIn('id', $memberSessions)->delete();
            foreach (['sessions', 'user_preferences'] as $table) {
                DB::table($table)->whereIn('user_id', $members)->delete();
            }
            User::query()->whereIn('id', $members)->delete();
            foreach (['application_notifications', 'applicant_consents', 'applicant_events', 'applicant_sessions'] as $table) {
                DB::table($table)->whereIn('applicant_id', $ids)->delete();
            }
            Applicant::query()->whereIn('id', $ids)->delete();
        });
    }

    /** @param array<string, mixed> $fields */
    private function applicant(string $email, ApplicantStatus $status, string $step, CarbonImmutable $createdAt, array $fields, bool $verified = true, ?CarbonImmutable $updatedAt = null): Applicant
    {
        $applicant = new Applicant;
        $applicant->timestamps = false;
        $applicant->forceFill([
            'email' => $email, 'status' => $status, 'current_step' => $step, 'revision' => 1,
            'email_verified_at' => $verified ? $createdAt : null,
            'created_at' => $createdAt,
            'updated_at' => $updatedAt ?? $fields['reviewed_at'] ?? $fields['submitted_at'] ?? $createdAt,
            ...$fields,
        ])->save();
        $this->lifecycleEvents($applicant, $status, $createdAt);

        return $applicant;
    }

    /** The events the real flow records: created, e-mail confirmed, submitted, notes, decision, restart or rate limit. */
    private function lifecycleEvents(Applicant $applicant, ApplicantStatus $status, CarbonImmutable $createdAt): void
    {
        $at = fn ($value) => $value === null ? null : CarbonImmutable::parse($value);
        $events = [
            ['created', 'email', $createdAt->subMinutes(3), null],
            ['email_verified', 'otp', $at($applicant->email_verified_at), null],
            ['submitted', null, $at($applicant->submitted_at), null],
            ['notes_updated', null, $applicant->admin_notes ? ($at($applicant->reviewed_at) ?? CarbonImmutable::now())->subMinutes(30) : null, $applicant->reviewed_by],
            ['approved', null, $status === ApplicantStatus::Approved ? $at($applicant->reviewed_at) : null, $applicant->reviewed_by],
            ['rejected', null, $status === ApplicantStatus::Rejected ? $at($applicant->reviewed_at) : null, $applicant->reviewed_by],
            ['abandoned', 'email', $status === ApplicantStatus::Abandoned ? $createdAt->addMinutes(5) : null, null],
            ['rate_limited', 'email', $status === ApplicantStatus::RateLimited ? $createdAt->addMinutes(2) : null, null],
        ];
        foreach ($events as [$type, $step, $when, $actor]) {
            if ($when !== null) {
                $applicant->events()->create(['event_key' => 'demo:'.$type, 'event_type' => $type, 'step' => $step, 'occurred_at' => $when, 'actor_user_id' => $actor]);
            }
        }
    }

    /** The two acceptances given with the e-mail, with how much of each document was read (null = not opened). */
    private function entryConsents(Applicant $applicant, CarbonImmutable $at, ?int $privacyRead, ?int $proposalRead): void
    {
        $this->consent($applicant, 'personal_data', $this->terms->versionFor('personal_data'), $at, $privacyRead !== null, $privacyRead);
        $this->consent($applicant, 'community', $this->terms->versionFor('community'), $at, $proposalRead !== null, $proposalRead);
    }

    /** The final confirmations, all in one click, with how much of the group rules was read (null = not opened). */
    private function termsConsents(Applicant $applicant, CarbonImmutable $at, ?int $rulesRead = null): void
    {
        foreach (ApplicationTerms::TERMS_STEP_CONSENTS as $key) {
            $current = $this->terms->current($key);
            if ($this->terms->documentFor($key) !== null) {
                $this->consent($applicant, $key, $current->version, $at, $rulesRead !== null, $rulesRead);

                continue;
            }
            $applicant->consents()->create(['consent_key' => $key, 'version' => $current->version, 'terms_version_id' => $current->id, 'accepted_at' => $at]);
        }
    }

    /** An acceptance about a document; an older version (not in the database) keeps only its version string, like old data. */
    private function consent(Applicant $applicant, string $key, string $version, CarbonImmutable $at, bool $opened, ?int $scroll): void
    {
        $statement = $this->terms->current($key);
        $document = $this->terms->documentFor($key);
        $known = $statement->version === $version;
        $applicant->consents()->create([
            'consent_key' => $key, 'version' => $version, 'terms_version_id' => $known ? $statement->id : null, 'accepted_at' => $at,
            'document_version' => $version, 'document_version_id' => $known ? $document?->id : null,
            'document_opened' => $opened, 'document_max_scroll_percent' => $opened ? $scroll : null,
        ]);
    }

    private function notification(Applicant $applicant, string $status, CarbonImmutable $at): void
    {
        DB::table('application_notifications')->insert([
            'applicant_id' => $applicant->id, 'status' => $status, 'attempts' => $status === 'pending' ? 0 : 1,
            'available_at' => $at, 'claimed_at' => $status === 'pending' ? null : $at, 'sent_at' => $status === 'sent' ? $at : null,
            'created_at' => $at, 'updated_at' => $at,
        ]);
    }
}
