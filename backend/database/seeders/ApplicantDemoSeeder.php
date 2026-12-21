<?php

namespace Database\Seeders;

use App\Enums\ApplicantStatus;
use App\Enums\MemberType;
use App\Models\Applicant;
use App\Models\User;
use App\Services\ApplicantLifecycle;
use App\Services\ApplicantSessions;
use App\Services\ApplicationTerms;
use Carbon\CarbonImmutable;
use Database\Seeders\Concerns\RefusesOutsideLocal;
use Database\Seeders\Support\Clock;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Local demo data for the admin area (/applicants): applications in every tab and the states that never show there.
 * Part of the default seed (`php artisan migrate:fresh --seed`); also runs alone with
 * `php artisan db:seed --class=ApplicantDemoSeeder`. Running again replaces the previous demo data.
 *
 * The names are of publicly out gay people, except the minor's, which is made up. Everything else is made up too
 *
 * (birth dates, e-mails demo.*@example.test, profile handles with "demo-gaydevs", phone numbers that do not exist). Refuses to run outside the local environment.
 */
class ApplicantDemoSeeder extends Seeder
{
    use RefusesOutsideLocal;

    private const EMAIL_PATTERN = 'demo.%@example.test';

    public function __construct(private ApplicationTerms $terms, private ApplicantLifecycle $lifecycle, private ApplicantSessions $sessions) {}

    public function run(): void
    {
        $this->refuseOutsideLocal();
        $this->clear();
        $now = CarbonImmutable::now();
        $admin = User::query()->where('member_type', MemberType::ADMIN)->where('status', User::STATUS_ACTIVE)->orderBy('created_at')->first()
            ?? throw new RuntimeException('ApplicantDemoSeeder needs an administrator to decide applications: run DevelopmentUserSeeder first.');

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

        // Approved yesterday, with notes: decided by the real service, which also creates the member.
        $martin = $this->applicant('demo.martin@example.test', ApplicantStatus::Pending, 'submitted', $now->subDays(4), [
            'first_name' => 'Ricky', 'last_name' => 'Martin', 'birth_date' => '1994-12-24', 'whatsapp' => '+5511900000006',
            'linkedin' => 'https://www.linkedin.com/in/demo-gaydevs-martin', 'github' => 'https://github.com/demo-gaydevs-martin',
            'referral_source' => 'linkedin', 'collaboration_interest' => true, 'collaboration_community' => true,
            'collaboration_platform' => true, 'submitted_at' => $now->subDays(3),
        ]);
        $this->entryConsents($martin, $now->subDays(4)->subMinutes(1), privacyRead: 100, proposalRead: 100);
        $this->termsConsents($martin, $now->subDays(3)->subMinutes(5), rulesRead: 100);
        $this->notification($martin, 'sent', $now->subDays(3));
        $this->decide($martin, true, $admin, $now->subDay(), 'Conversamos no zap, gente boa.');

        // Rejected 4 days ago, with notes.
        $john = $this->applicant('demo.john@example.test', ApplicantStatus::Pending, 'submitted', $now->subDays(8), [
            'first_name' => 'Elton', 'last_name' => 'John', 'birth_date' => '1988-03-25', 'whatsapp' => '+5541900000007',
            'linkedin' => 'https://www.linkedin.com/in/demo-gaydevs-john', 'github_skip_confirmed_at' => $now->subDays(7),
            'referral_source' => 'google', 'collaboration_interest' => false, 'submitted_at' => $now->subDays(7),
        ]);
        $this->entryConsents($john, $now->subDays(8)->subMinutes(1), privacyRead: null, proposalRead: null);
        $this->termsConsents($john, $now->subDays(7)->subMinutes(2));
        $this->notification($john, 'sent', $now->subDays(7));
        $this->decide($john, false, $admin, $now->subDays(4), 'Exemplo de recusa para teste.');

        // More of the same, with made-up men, so every tab has a queue to scroll: waiting for review (one for 12 days,
        // one that has just arrived), decided by the service, in progress at other steps, a second minor, and more
        // that never showed in the admin area.
        $this->submitted('moreira', 'Rafael', 'Moreira', '1996-04-12', '+5511900000011', $now->subDays(1)->subHours(4), $now->subDays(1), 'amigo');
        $this->submitted('barbosa', 'Thiago', 'Barbosa', '1990-09-30', '+5521900000012', $now->subDays(12)->subHours(2), $now->subDays(12), 'linkedin', github: false);
        $this->submitted('pires', 'Leandro', 'Pires', '2001-01-18', '+5531900000013', $now->subMinutes(55), $now->subMinutes(30), 'instagram');
        $farias = $this->submitted('farias', 'Gustavo', 'Farias', '1993-07-07', '+5511900000014', $now->subDays(6)->subHours(1), $now->subDays(6), 'evento gaydevs');
        $this->decide($farias, true, $admin, $now->subDays(2));
        $cardoso = $this->submitted('cardoso', 'Matheus', 'Cardoso', '1999-02-21', '+5551900000015', $now->subDays(2)->subHours(8), $now->subDays(2)->subHours(6), 'google');
        $this->decide($cardoso, true, $admin, $now->subHours(6), 'Quer ajudar na plataforma.');
        $teixeira = $this->submitted('teixeira', 'Lucas', 'Teixeira', '1987-11-03', '+5561900000016', $now->subDays(10)->subHours(3), $now->subDays(10), 'amigo');
        $this->decide($teixeira, false, $admin, $now->subDays(9), 'Perfil sem relação com a comunidade.');

        $castro = $this->applicant('demo.castro@example.test', ApplicantStatus::Draft, 'origin', $now->subDays(3)->subHours(2), [
            'first_name' => 'Vinícius', 'last_name' => 'Castro', 'birth_date' => '1995-05-09', 'whatsapp' => '+5511900000017',
            'linkedin' => 'https://www.linkedin.com/in/demo-gaydevs-castro', 'github' => 'https://github.com/demo-gaydevs-castro',
        ], updatedAt: $now->subDays(3));
        $this->entryConsents($castro, $now->subDays(3)->subHours(2)->subMinutes(1), privacyRead: 100, proposalRead: 80);
        $dias = $this->applicant('demo.dias@example.test', ApplicantStatus::Draft, 'terms', $now->subHours(9), [
            'first_name' => 'Renan', 'last_name' => 'Dias', 'birth_date' => '1992-08-16', 'whatsapp' => '+5571900000018',
            'linkedin' => 'https://www.linkedin.com/in/demo-gaydevs-dias', 'github_skip_confirmed_at' => $now->subHours(8),
            'referral_source' => 'instagram', 'collaboration_interest' => true, 'collaboration_community' => true,
        ], updatedAt: $now->subHours(5));
        $this->entryConsents($dias, $now->subHours(9)->subMinutes(1), privacyRead: 100, proposalRead: 100);
        $davi = $this->applicant('demo.davi@example.test', ApplicantStatus::Draft, 'birth_date', $now->subDays(2), [
            'first_name' => 'Davi', 'last_name' => 'Demo', 'birth_date' => $now->subYears(15)->subMonths(8)->toDateString(),
        ], updatedAt: $now->subDays(2)->addMinutes(3));
        $this->entryConsents($davi, $now->subDays(2)->subMinutes(1), privacyRead: 100, proposalRead: null);
        $davi->events()->create(['event_key' => 'demo:minor_blocked', 'event_type' => 'minor_blocked', 'step' => 'birth_date', 'occurred_at' => $now->subDays(2)->addMinutes(3)]);

        // Whoever confirmed the e-mail holds a session, opened when they confirmed it (the service ends any older one).
        foreach ([$castro, $dias, $davi, $gustavo, $sivan, $minor] as $draft) {
            Clock::during(CarbonImmutable::parse($draft->email_verified_at), fn () => $this->sessions->issue($draft));
        }

        $this->applicant('demo.noronha@example.test', ApplicantStatus::Unverified, 'email', $now->subDays(1), [], verified: false);
        $this->applicant('demo.santiago@example.test', ApplicantStatus::Abandoned, 'email', $now->subDays(3), [], verified: false);

        // Never shown in the admin area: they did not prove the e-mail.
        $this->applicant('demo.milk@example.test', ApplicantStatus::Unverified, 'email', $now->subMinutes(8), [], verified: false);
        $this->applicant('demo.mckellen@example.test', ApplicantStatus::Abandoned, 'email', $now->subHours(2), [], verified: false);
        $this->applicant('demo.harris@example.test', ApplicantStatus::RateLimited, 'email', $now->subHours(1), [], verified: false);
    }

    /** An application sent and waiting for review, with its consents and the confirmation e-mail already sent. */
    private function submitted(string $handle, string $first, string $last, string $birth, string $phone, CarbonImmutable $createdAt, CarbonImmutable $submittedAt, string $source, bool $github = true): Applicant
    {
        $applicant = $this->applicant("demo.{$handle}@example.test", ApplicantStatus::Pending, 'submitted', $createdAt, [
            'first_name' => $first, 'last_name' => $last, 'birth_date' => $birth, 'whatsapp' => $phone,
            'linkedin' => "https://www.linkedin.com/in/demo-gaydevs-{$handle}",
            ...($github ? ['github' => "https://github.com/demo-gaydevs-{$handle}"] : ['github_skip_confirmed_at' => $submittedAt->subMinutes(5)]),
            'referral_source' => $source, 'collaboration_interest' => true, 'collaboration_community' => true, 'collaboration_platform' => false,
            'submitted_at' => $submittedAt,
        ]);
        $this->entryConsents($applicant, $createdAt->subMinutes(1), privacyRead: 100, proposalRead: 100);
        $this->termsConsents($applicant, $submittedAt->subMinutes(3), rulesRead: 100);
        $this->notification($applicant, 'sent', $submittedAt);

        return $applicant;
    }

    /** Approves or rejects through the application service at the given moment, after the admin saved their notes. */
    private function decide(Applicant $applicant, bool $approve, User $admin, CarbonImmutable $at, ?string $notes = null): void
    {
        if ($notes !== null) {
            $applicant->forceFill(['admin_notes' => $notes])->save();
            $applicant->events()->create(['event_key' => 'demo:notes_updated', 'event_type' => 'notes_updated', 'occurred_at' => $at->subMinutes(30), 'actor_user_id' => $admin->id]);
        }
        Clock::during($at, fn () => $approve ? $this->lifecycle->approve($applicant, $admin) : $this->lifecycle->reject($applicant, $admin));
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
            // Status changes made in QA leave audit records that point at the demo members (as target or as author);
            // this local fixture cleanup, through the query builder, is how they go before their members do.
            DB::table('user_change_logs')->whereIn('user_id', $members)->orWhereIn('actor_user_id', $members)->delete();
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
