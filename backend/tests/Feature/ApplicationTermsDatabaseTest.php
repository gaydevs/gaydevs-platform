<?php

use App\Enums\MemberType;
use App\Models\Applicant;
use App\Models\TermsDocumentVersion;
use App\Models\User;
use App\Services\ApplicationTerms;
use App\Support\TermsPublication;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

/** Publishes a new version of a key, as a future text migration would. */
function publishTermsVersion(string $key, string $version, array $body, ?DateTimeInterface $at = null, bool $draft = false): TermsDocumentVersion
{
    return TermsDocumentVersion::query()->create(['document_key' => $key, 'version' => $version, 'body' => $body, 'is_draft' => $draft, 'published_at' => $at ?? now()]);
}

test('the texts come from the database: labels for the checks, full statements and documents', function () {
    $consents = collect($this->getJson('/applications/terms')->assertOk()->json('consents'))->keyBy('key');

    expect($consents['personal_data'])->toMatchArray(['label' => 'autorizo o tratamento dos meus dados, conforme política de privacidade', 'link_text' => 'política de privacidade', 'document' => 'privacy', 'step' => 'entry'])
        ->and($consents['gay'])->toMatchArray(['label' => 'sou gay', 'document' => null, 'step' => 'terms'])
        // The group rules open from the final check.
        ->and($consents['sfw'])->toMatchArray(['link_text' => 'regras dos grupos SFW e NSFW', 'document' => 'rules'])
        // The progressive proposal has its own text, opened from its own check.
        ->and($consents['values'])->toMatchArray(['link_text' => 'proposta progressista e de esquerda', 'document' => 'progressive', 'step' => 'terms'])
        // SFW and NSFW share one check (same label) but keep their own full statements.
        ->and($consents['sfw']['label'])->toBe($consents['nsfw']['label'])
        ->and($consents['sfw']['text'])->not->toBe($consents['nsfw']['text']);
    $this->getJson('/applications/terms')->assertJsonCount(7, 'privacy_sections')->assertJsonCount(5, 'proposal.paragraphs')
        ->assertJsonCount(2, 'rules.paragraphs')->assertJsonPath('rules.title', 'Regras dos grupos')
        ->assertJsonCount(3, 'progressive.paragraphs')->assertJsonPath('progressive.title', 'Proposta progressista e de esquerda');
});

test('the current version is the latest published one; drafts in waiting and future dates do not count', function () {
    $terms = fn () => app(ApplicationTerms::class);
    $original = $terms()->versionFor('gay');

    TermsDocumentVersion::query()->create(['document_key' => 'gay', 'version' => 'not-published', 'body' => ['label' => 'x', 'text' => 'x'], 'is_draft' => false, 'published_at' => null]);
    publishTermsVersion('gay', 'scheduled', ['label' => 'y', 'text' => 'y'], now()->addDay());
    expect($terms()->versionFor('gay'))->toBe($original);

    publishTermsVersion('gay', '2027-01-01', ['label' => 'sou gay', 'text' => 'sou gay']);
    expect($terms()->versionFor('gay'))->toBe('2027-01-01');
    $this->getJson('/applications/terms')->assertJsonFragment(['key' => 'gay', 'version' => '2027-01-01']);
});

test('the current texts are the final ones approved, all under one version', function () {
    $terms = app(ApplicationTerms::class);
    foreach (['privacy', 'proposal', 'rules', 'progressive', 'personal_data', 'community', 'gay', 'developer', 'sfw', 'nsfw', 'values'] as $key) {
        expect($terms->current($key)->version)->toBe('2026-12-15')->and($terms->current($key)->is_draft)->toBeFalse();
    }
    expect($terms->current('values')->body)->toMatchArray([
        'label' => 'entendi a proposta progressista e de esquerda da comunidade',
        'link_text' => 'proposta progressista e de esquerda',
    ]);
    $sections = collect($terms->current('privacy')->body['sections'])->keyBy('id');

    expect($terms->current('personal_data')->body['label'])->toBe('autorizo o tratamento dos meus dados, conforme política de privacidade')
        ->and($terms->current('community')->body)->toMatchArray(['label' => 'conheço a proposta', 'text' => 'Conheço a proposta do gaydevs.'])
        ->and($terms->current('proposal')->body['paragraphs'][3])->toBe('O gaydevs é uma comunidade progressista e de esquerda. O apoio mútuo que a gente busca nasce da luta por direitos e por mais diversidade na tecnologia, e a gente espera que quem entra concorde com isso.')
        ->and($terms->current('proposal')->body['paragraphs'][4])->toBe('A gente quer uma comunidade engajada e coesa, não necessariamente grande.')
        ->and($terms->current('progressive')->body['paragraphs'])->toBe([
            'O gaydevs é uma comunidade progressista e de esquerda.',
            'Isso orienta como a gente se organiza e quem a gente quer por perto: pessoas que respeitam a diversidade e a luta por direitos, dentro e fora da comunidade.',
            'Antes de entrar, é preciso entender essa proposta e estar de acordo com ela.',
        ])
        ->and($sections->keys()->all())->toBe(['responsavel', 'dados', 'acesso', 'perfis', 'compartilhamento', 'retencao', 'direitos'])
        ->and($sections['perfis']['text'])->toContain('para analisar candidaturas.')->not->toContain('validar')
        ->and($sections['compartilhamento']['text'])->toContain('proteção antispam processam os dados necessários à operação. Esses serviços')->not->toContain('GitHub')
        ->and($sections['acesso']['title'])->toBe('Dados de acesso e leitura')
        ->and($sections['acesso']['text'])->toContain('as regras dos grupos e até onde rolou cada texto')
        ->and($sections['retencao']['text'])->toContain('o final do endereço IP é apagado 90 dias depois')
        ->not->toContain('Não há exclusão automática')
        ->and($sections['dados']['text'])->toContain('Esse dado é sensível por natureza e não é possível administrar a comunidade sem tratar dados sensíveis.')
        ->and($sections['direitos']['text'])->toStartWith('Você pode solicitar confirmação e acesso,')
        ->and($sections['acesso']['text'])->toContain('idioma, a página ou operação acessada e, nas páginas públicas, a página de onde você veio.')
        ->and($terms->current('rules')->body['paragraphs'])->toBe([
            'Grupo principal (SFW): é o primeiro grupo de ingresso. Valem respeito e convivência; não há conteúdo adulto nem flerte.',
            'Grupo NSFW: é o único em que há conteúdo adulto e flerte.',
        ])
        // What is stored as accepted is exactly what the rules dialog shows.
        ->and([$terms->current('sfw')->body['text'], $terms->current('nsfw')->body['text']])->toBe($terms->current('rules')->body['paragraphs']);
    // The part that becomes the link closes the label, which is how the form splits it.
    foreach (['personal_data', 'community', 'sfw', 'nsfw'] as $key) {
        expect($terms->current($key)->body['label'])->toEndWith($terms->current($key)->body['link_text']);
    }
});

test('production only takes applications when no current text is a draft (T035)', function () {
    expect(app(ApplicationTerms::class)->finalized())->toBeTrue();

    publishTermsVersion('gay', '2027-01-01-draft', ['label' => 'sou gay', 'text' => 'sou gay'], draft: true);
    expect(app(ApplicationTerms::class)->finalized())->toBeFalse();

    publishTermsVersion('gay', '2027-01-02', ['label' => 'sou gay', 'text' => 'sou gay']);
    expect(app(ApplicationTerms::class)->finalized())->toBeTrue();

    // Documents count too, the group rules and the progressive proposal included.
    publishTermsVersion('rules', '2027-01-03-draft', ['paragraphs' => ['x']], draft: true);
    expect(app(ApplicationTerms::class)->finalized())->toBeFalse();
    publishTermsVersion('rules', '2027-01-04', ['paragraphs' => ['x']]);
    publishTermsVersion('progressive', '2027-01-05-draft', ['paragraphs' => ['x']], draft: true);
    expect(app(ApplicationTerms::class)->finalized())->toBeFalse();
});

test('an acceptance points to the exact version accepted, and the admin keeps seeing that text after a new version', function () {
    $applicant = Applicant::factory()->draft()->create();
    $terms = app(ApplicationTerms::class);
    $terms->record($applicant, ['gay', 'personal_data'], ['personal_data' => $terms->current('privacy')->version], ['personal_data' => 80]);
    $consent = $applicant->consents()->where('consent_key', 'personal_data')->sole();
    expect($consent->terms_version_id)->toBe($terms->current('personal_data')->id)
        ->and($consent->document_version_id)->toBe($terms->current('privacy')->id)
        ->and($consent->document_max_scroll_percent)->toBe(80);

    publishTermsVersion('gay', '2027-01-01', ['label' => 'sou gay, texto novo', 'text' => 'sou gay, texto novo']);
    $applicant->forceFill(['status' => 'pending', 'submitted_at' => now()])->save();
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $consents = collect($this->actingAs($admin)->getJson('/applications/'.$applicant->id)->assertOk()->json('consents'))->keyBy('consent_key');
    expect($consents['gay'])->toMatchArray(['label' => 'sou gay', 'text' => 'sou gay'])
        ->and($consents['personal_data']['label'])->toBe('autorizo o tratamento dos meus dados, conforme política de privacidade')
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

test('every text migration publishes each document together with its statements', function () {
    // The database here comes from running every migration: a future one that publishes a document without the new
    // version of its statements (TermsPublication::document) fails this test before the deploy.
    expect(app(ApplicationTerms::class)->synchronized())->toBeTrue();
});

test('a document newer than its statements takes the registration offline until they follow', function () {
    config([
        'mail.from.address' => 'admin@example.test',
        'app.frontend_url' => 'http://localhost:5173/gaydevs/platform',
        'applications.support_whatsapp' => '5511999999999',
        'applications.turnstile' => ['sitekey' => 'public-test', 'secret' => 'private-test', 'hostname' => 'localhost', 'action' => 'application_otp'],
    ]);
    $this->getJson('/applications/config')->assertOk()->assertJsonPath('enabled', true);
    expect(app(ApplicationTerms::class)->synchronized())->toBeTrue();

    // A new privacy notice without a new statement version: an earlier acceptance would still pass as current.
    $this->travel(1)->minute();
    publishTermsVersion('privacy', '2027-01-01', app(ApplicationTerms::class)->current('privacy')->body);
    expect(app(ApplicationTerms::class)->synchronized())->toBeFalse();
    $this->getJson('/applications/config')->assertOk()->assertExactJson(['enabled' => false]);

    publishTermsVersion('personal_data', '2027-01-01', app(ApplicationTerms::class)->current('personal_data')->body);
    expect(app(ApplicationTerms::class)->synchronized())->toBeTrue();
    $this->getJson('/applications/config')->assertOk()->assertJsonPath('enabled', true);
});

test('publishing a document republishes its statements with the same text, so earlier acceptances are not current', function () {
    $applicant = Applicant::factory()->draft()->create();
    $terms = app(ApplicationTerms::class);
    $terms->record($applicant, [...ApplicationTerms::ENTRY_CONSENTS, ...ApplicationTerms::TERMS_STEP_CONSENTS]);
    $terms->ensureCurrent($applicant);
    $sfw = $terms->current('sfw');
    $developer = $terms->current('developer');

    $this->travel(1)->minute();
    TermsPublication::document('rules', '2027-01-01', ['paragraphs' => ['Regras novas.']]);

    $terms = app(ApplicationTerms::class);
    expect($terms->synchronized())->toBeTrue()
        ->and($terms->current('rules')->body)->toBe(['paragraphs' => ['Regras novas.']])
        ->and($terms->current('sfw')->version)->toBe('2027-01-01')
        ->and($terms->current('nsfw')->version)->toBe('2027-01-01')
        ->and($terms->current('sfw')->body)->toBe($sfw->body)
        ->and($terms->current('sfw')->is_draft)->toBeFalse()
        // Statements about other documents, or about none, keep their version.
        ->and($terms->current('developer')->id)->toBe($developer->id)
        ->and($terms->current('personal_data')->version)->toBe('2026-12-15');
    expect(fn () => $terms->ensureCurrent($applicant))->toThrow(ValidationException::class);

    // A draft document publishes draft statements; running the same publication again changes nothing.
    TermsPublication::document('progressive', '2027-02-01-draft', ['paragraphs' => ['x']], draft: true);
    TermsPublication::document('progressive', '2027-02-01-draft', ['paragraphs' => ['x']], draft: true);
    expect(app(ApplicationTerms::class)->current('values')->is_draft)->toBeTrue()
        ->and(TermsDocumentVersion::query()->where('document_key', 'values')->where('version', '2027-02-01-draft')->count())->toBe(1);
});

test('an acceptance keeps the document version it was recorded with', function () {
    $applicant = Applicant::factory()->draft()->create();
    $terms = app(ApplicationTerms::class);
    $privacy = $terms->current('privacy');
    $terms->record($applicant, [...ApplicationTerms::ENTRY_CONSENTS, ...ApplicationTerms::TERMS_STEP_CONSENTS], ['personal_data' => $privacy->version], ['personal_data' => 100]);

    // A document published on its own (outside the procedure): the receipt is not moved to it.
    $this->travel(1)->minute();
    publishTermsVersion('privacy', '2027-01-01', $privacy->body);
    $terms = app(ApplicationTerms::class);
    $terms->record($applicant, ['personal_data'], [], []);
    $consent = $applicant->consents()->where('consent_key', 'personal_data')->sole();
    expect($consent->document_version_id)->toBe($privacy->id)
        ->and($consent->document_version)->toBe($privacy->version)
        ->and($consent->document_opened)->toBeTrue()
        ->and($consent->document_max_scroll_percent)->toBe(100);
    // And the acceptance of the previous notice does not count as current.
    expect(fn () => $terms->ensureCurrent($applicant))->toThrow(ValidationException::class);
});
