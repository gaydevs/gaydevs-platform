<?php

use App\Enums\MemberType;
use App\Models\Applicant;
use App\Models\TermsDocumentVersion;
use App\Models\User;
use App\Services\ApplicationTerms;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/** Publishes a new version of a key, as a future text migration would. */
function publishTermsVersion(string $key, string $version, array $body, ?DateTimeInterface $at = null, bool $draft = false): TermsDocumentVersion
{
    return TermsDocumentVersion::query()->create(['document_key' => $key, 'version' => $version, 'body' => $body, 'is_draft' => $draft, 'published_at' => $at ?? now()]);
}

test('the texts come from the database: labels for the checks, full statements and documents', function () {
    $consents = collect($this->getJson('/applications/terms')->assertOk()->json('consents'))->keyBy('key');

    expect($consents['personal_data'])->toMatchArray(['label' => 'estou ciente da política de privacidade', 'link_text' => 'política de privacidade', 'step' => 'entry'])
        ->and($consents['gay'])->toMatchArray(['label' => 'sou gay', 'step' => 'terms'])
        // SFW and NSFW share one check (same label) but keep their own full statements.
        ->and($consents['sfw']['label'])->toBe($consents['nsfw']['label'])
        ->and($consents['sfw']['text'])->not->toBe($consents['nsfw']['text']);
    $this->getJson('/applications/terms')->assertJsonCount(6, 'privacy_sections')->assertJsonCount(3, 'proposal.paragraphs');
});

test('the current version is the latest published one; drafts in waiting and future dates do not count', function () {
    $terms = fn () => app(ApplicationTerms::class);
    $original = $terms()->versionFor('gay');

    TermsDocumentVersion::query()->create(['document_key' => 'gay', 'version' => 'not-published', 'body' => ['label' => 'x', 'text' => 'x'], 'is_draft' => false, 'published_at' => null]);
    publishTermsVersion('gay', 'scheduled', ['label' => 'y', 'text' => 'y'], now()->addDay());
    expect($terms()->versionFor('gay'))->toBe($original);

    publishTermsVersion('gay', '2026-12-01', ['label' => 'sou gay', 'text' => 'sou gay']);
    expect($terms()->versionFor('gay'))->toBe('2026-12-01');
    $this->getJson('/applications/terms')->assertJsonFragment(['key' => 'gay', 'version' => '2026-12-01']);
});

test('the current texts are the final ones of 2026-11-30, with the wording of the last drafts', function () {
    foreach (['privacy', 'proposal', 'personal_data', 'community', 'gay', 'developer', 'sfw', 'nsfw'] as $key) {
        $current = app(ApplicationTerms::class)->current($key);
        $draft = TermsDocumentVersion::query()->where('document_key', $key)->where('is_draft', true)->sole();

        expect($current->version)->toBe('2026-11-30')->and($current->is_draft)->toBeFalse()
            ->and($current->body)->toBe($draft->body);
    }
});

test('production only takes applications when no current text is a draft (T035)', function () {
    expect(app(ApplicationTerms::class)->finalized())->toBeTrue();

    publishTermsVersion('gay', '2026-12-01-draft', ['label' => 'sou gay', 'text' => 'sou gay'], draft: true);
    expect(app(ApplicationTerms::class)->finalized())->toBeFalse();

    publishTermsVersion('gay', '2026-12-02', ['label' => 'sou gay', 'text' => 'sou gay']);
    expect(app(ApplicationTerms::class)->finalized())->toBeTrue();
});

test('an acceptance points to the exact version accepted, and the admin keeps seeing that text after a new version', function () {
    $applicant = Applicant::factory()->draft()->create();
    $terms = app(ApplicationTerms::class);
    $terms->record($applicant, ['gay', 'personal_data'], ['personal_data' => $terms->current('privacy')->version], ['personal_data' => 80]);
    $consent = $applicant->consents()->where('consent_key', 'personal_data')->sole();
    expect($consent->terms_version_id)->toBe($terms->current('personal_data')->id)
        ->and($consent->document_version_id)->toBe($terms->current('privacy')->id)
        ->and($consent->document_max_scroll_percent)->toBe(80);

    publishTermsVersion('gay', '2026-12-01', ['label' => 'sou gay, texto novo', 'text' => 'sou gay, texto novo']);
    $applicant->forceFill(['status' => 'pending', 'submitted_at' => now()])->save();
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $consents = collect($this->actingAs($admin)->getJson('/applications/'.$applicant->id)->assertOk()->json('consents'))->keyBy('consent_key');
    expect($consents['gay'])->toMatchArray(['label' => 'sou gay', 'text' => 'sou gay'])
        ->and($consents['personal_data']['label'])->toBe('estou ciente da política de privacidade')
        ->and($consents['personal_data'])->not->toHaveKey('terms_version_id');
});

test('reading never goes down: a second start with less reading keeps the highest percentage and the first moment', function () {
    $applicant = Applicant::factory()->draft()->create();
    $terms = app(ApplicationTerms::class);
    $privacy = $terms->current('privacy')->version;
    $terms->record($applicant, ['personal_data'], ['personal_data' => $privacy], ['personal_data' => 100]);
    $first = $applicant->consents()->sole()->accepted_at;
    $this->travel(1)->hour();
    $terms->record($applicant, ['personal_data'], ['personal_data' => $privacy], ['personal_data' => 50]);
    $terms->record($applicant, ['personal_data'], [], []);
    $consent = $applicant->consents()->sole();
    expect($consent->document_max_scroll_percent)->toBe(100)->and($consent->document_opened)->toBeTrue()
        ->and($consent->accepted_at->equalTo($first))->toBeTrue();
});
