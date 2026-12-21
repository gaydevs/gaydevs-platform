<?php

use App\Enums\MemberType;
use App\Enums\OtpRequestStatus;
use App\Exceptions\UserChangeRefusedException;
use App\Mail\LoginOtpMail;
use App\Models\Applicant;
use App\Models\AuthenticatedSession;
use App\Models\OtpRequest;
use App\Models\User;
use App\Models\UserChangeLog;
use App\Models\VisitorObservation;
use App\Services\AuthenticatedSessionManager;
use App\Services\UserChanges\EditableUserFields;
use App\Services\UserChanges\StatusField;
use App\Services\UserChanges\UserChangeService;
use App\Services\UserChanges\UserField;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

uses(RefreshDatabase::class);

function adminActing(array $attributes = []): User
{
    $admin = User::factory()->create([...$attributes, 'member_type' => MemberType::ADMIN]);
    Sanctum::actingAs($admin);

    return $admin;
}

function patchUser($test, User $target, array $body = [])
{
    return $test->patchJson('/admin/users/'.$target->id, [
        'changes' => ['status' => User::STATUS_INACTIVE],
        'expected_version' => $target->fresh()->row_version,
        'event_key' => (string) Str::uuid(),
        ...$body,
    ]);
}

test('only active admins reach the user administration endpoints', function () {
    $target = User::factory()->create();

    $this->getJson('/admin/users')->assertUnauthorized();
    $this->patchJson('/admin/users/'.$target->id, [])->assertUnauthorized();

    Sanctum::actingAs(User::factory()->create());
    $this->getJson('/admin/users')->assertForbidden();
    $this->getJson('/admin/users/'.$target->id)->assertForbidden();
    patchUser($this, $target)->assertForbidden();

    Sanctum::actingAs(User::factory()->inactive()->create(['member_type' => MemberType::ADMIN]));
    $this->getJson('/admin/users')->assertForbidden();
    Sanctum::actingAs(User::factory()->inactive()->create(['member_type' => MemberType::ADMIN]));
    patchUser($this, $target)->assertForbidden();

    expect($target->fresh()->status)->toBe(User::STATUS_ACTIVE)
        ->and(UserChangeLog::query()->count())->toBe(0);
});

test('the list has every user, inactive included, alphabetically, without e-mail', function () {
    adminActing(['name' => 'Bruno']);
    User::factory()->create(['name' => 'Carla']);
    User::factory()->inactive()->create(['name' => 'Ana']);

    $response = $this->getJson('/admin/users')->assertOk();

    expect($response->json('data.*.name'))->toBe(['Ana', 'Bruno', 'Carla'])
        ->and($response->json('data.0.status'))->toBe('inactive')
        ->and($response->json('data.0'))->not->toHaveKey('email')
        ->and($response->headers->get('Cache-Control'))->toContain('no-store');
});

test('deactivating and reactivating logs exactly one record each with every field of the change', function () {
    $admin = adminActing();
    $target = User::factory()->create();

    $response = patchUser($this, $target, ['reason' => 'Pediu para sair'])->assertOk();

    $response->assertJsonPath('user.status', 'inactive')->assertJsonPath('user.row_version', 2)->assertJsonPath('changed', true);
    $log = UserChangeLog::query()->sole();
    expect($log->user_id)->toBe($target->id)
        ->and($log->actor_user_id)->toBe($admin->id)
        ->and($log->field)->toBe('status')
        ->and($log->old_value)->toBe('active')
        ->and($log->new_value)->toBe('inactive')
        ->and($log->reason)->toBe('Pediu para sair')
        ->and($log->occurred_at)->not->toBeNull()
        ->and($log->operation_id)->not->toBeEmpty()
        ->and($log->visitor_observation_id)->not->toBeNull();

    patchUser($this, $target->fresh(), ['changes' => ['status' => 'active']])->assertOk()->assertJsonPath('user.status', 'active');
    expect(UserChangeLog::query()->count())->toBe(2)->and($target->fresh()->row_version)->toBe(3);
});

test('the history is read most recent first with author and a readable change', function () {
    $admin = adminActing(['name' => 'Dani Admin']);
    $target = User::factory()->create();
    $this->travelTo(now()->subHour());
    patchUser($this, $target)->assertOk();
    $this->travelBack();
    patchUser($this, $target->fresh(), ['changes' => ['status' => 'active']])->assertOk();

    $history = $this->getJson('/admin/users/'.$target->id)->assertOk()->json('history');

    expect($history)->toHaveCount(2)
        ->and($history[0]['description'])->toBe('Status: Inativo → Ativo')
        ->and($history[1]['description'])->toBe('Status: Ativo → Inativo')
        ->and($history[0]['actor_name'])->toBe($admin->name);
});

test('asking for the current status or repeating a request changes and logs nothing more', function () {
    adminActing();
    $target = User::factory()->create();

    patchUser($this, $target, ['changes' => ['status' => 'active']])
        ->assertOk()->assertJsonPath('changed', false)->assertJsonPath('replayed', false)->assertJsonPath('user.row_version', 1);
    expect(UserChangeLog::query()->count())->toBe(0);

    $body = ['event_key' => 'same-request', 'expected_version' => 1];
    patchUser($this, $target, $body)->assertOk()->assertJsonPath('changed', true);
    patchUser($this, $target, $body)->assertOk()->assertJsonPath('changed', false)->assertJsonPath('replayed', true)->assertJsonPath('user.row_version', 2);

    expect(UserChangeLog::query()->count())->toBe(1);
});

test('a failure writing the log rolls the change back', function () {
    $admin = adminActing();
    $target = User::factory()->create();
    UserChangeLog::creating(fn () => throw new RuntimeException('log failed'));

    expect(fn () => app(UserChangeService::class)->apply($target, $admin, ['status' => 'inactive'], 1, 'k1'))
        ->toThrow(RuntimeException::class, 'log failed');

    expect($target->fresh()->status)->toBe(User::STATUS_ACTIVE)
        ->and($target->fresh()->row_version)->toBe(1)
        ->and(UserChangeLog::query()->count())->toBe(0);
});

test('the author comes from the session and forged identifiers are rejected', function () {
    adminActing();
    $other = User::factory()->create();
    $target = User::factory()->create();

    foreach (['actor_user_id' => $other->id, 'user_id' => $other->id, 'id' => $other->id, 'row_version' => 99] as $key => $value) {
        patchUser($this, $target, [$key => $value])->assertUnprocessable()->assertJsonValidationErrors([$key]);
    }
    patchUser($this, $target, ['changes' => ['status' => 'inactive', 'email' => 'x@example.com']])
        ->assertUnprocessable()->assertJsonValidationErrors(['changes']);
    patchUser($this, $target, ['changes' => ['status' => 'banned']])->assertUnprocessable();

    expect($target->fresh()->status)->toBe(User::STATUS_ACTIVE)->and(UserChangeLog::query()->count())->toBe(0);
});

test('log records cannot be edited or deleted by the application', function () {
    adminActing();
    $target = User::factory()->create();
    patchUser($this, $target)->assertOk();
    $log = UserChangeLog::query()->sole();

    expect(fn () => $log->update(['reason' => 'x']))->toThrow(LogicException::class)
        ->and(fn () => $log->delete())->toThrow(LogicException::class);
    expect(fn () => User::query()->whereKey($target->id)->delete())->toThrow(QueryException::class);
});

test('an admin cannot deactivate themselves', function () {
    $admin = adminActing();
    User::factory()->create(['member_type' => MemberType::ADMIN]);

    patchUser($this, $admin)->assertUnprocessable()
        ->assertJsonPath('reason', 'self_deactivation')
        ->assertJsonPath('message', 'Você não pode desativar a si mesmo.');

    expect($admin->fresh()->status)->toBe(User::STATUS_ACTIVE)->and(UserChangeLog::query()->count())->toBe(0);
});

test('the last active admin is never deactivated', function () {
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);

    expect(fn () => (new StatusField)->authorize(User::factory()->create(), $admin, 'inactive'))
        ->toThrow(UserChangeRefusedException::class, 'Não é possível desativar o último admin ativo.');

    User::factory()->create(['member_type' => MemberType::ADMIN]);
    (new StatusField)->authorize(User::factory()->create(), $admin, 'inactive');
    expect(true)->toBeTrue();
});

test('an admin can deactivate another admin while other active admins remain', function () {
    adminActing();
    $other = User::factory()->create(['member_type' => MemberType::ADMIN]);

    patchUser($this, $other)->assertOk()->assertJsonPath('user.status', 'inactive');
});

test('a second concurrent change gets a conflict and leaves no orphan log', function () {
    adminActing();
    $target = User::factory()->create();

    patchUser($this, $target)->assertOk();
    // Both admins loaded version 1; the second one's request is stale.
    patchUser($this, $target, ['changes' => ['status' => 'active'], 'expected_version' => 1])->assertConflict();

    expect($target->fresh()->status)->toBe(User::STATUS_INACTIVE)->and(UserChangeLog::query()->count())->toBe(1);
});

test('deactivating ends the web sessions and reactivating does not restore them', function () {
    adminActing();
    $target = User::factory()->create();
    $session = AuthenticatedSession::factory()->for($target)->create();
    DB::table('sessions')->insert([
        'id' => Str::random(40), 'user_id' => $target->id, 'ip_address' => '192.0.2.30',
        'user_agent' => 'test', 'payload' => '', 'last_activity' => now()->timestamp,
    ]);

    patchUser($this, $target)->assertOk();
    expect($session->fresh()->end_reason)->toBe('user_deactivated')
        ->and($session->fresh()->ended_at)->not->toBeNull()
        ->and(DB::table('sessions')->where('user_id', $target->id)->count())->toBe(0);

    patchUser($this, $target->fresh(), ['changes' => ['status' => 'active']])->assertOk();
    expect($session->fresh()->end_reason)->toBe('user_deactivated');
});

test('a deactivated user cannot sign in until reactivated', function () {
    Mail::fake();
    adminActing();
    $target = User::factory()->create();
    $this->postJson('/auth/otp', ['user_id' => $target->id])->assertAccepted();
    $pending = OtpRequest::query()->sole();
    $code = Mail::sent(LoginOtpMail::class)->last()->code;

    patchUser($this, $target)->assertOk();
    $this->postJson('/auth/otp', ['user_id' => $target->id])->assertForbidden()->assertJsonPath('reason', 'user_not_active');
    // The code issued before the deactivation is the right one: only the inactive account stops it.
    $this->withHeaders(['Origin' => 'http://127.0.0.1:5173', 'Referer' => 'http://127.0.0.1:5173/gaydevs/platform/'])
        ->postJson('/auth/verify', ['otp_request_id' => $pending->id, 'code' => $code])->assertStatus(422);
    expect(AuthenticatedSession::query()->where('user_id', $target->id)->count())->toBe(0)
        ->and($pending->fresh()->status)->toBe(OtpRequestStatus::Locked);

    patchUser($this, $target->fresh(), ['changes' => ['status' => 'active']])->assertOk();
    $this->postJson('/auth/otp', ['user_id' => $target->id])->assertAccepted();
});

test('registering a new editable field logs it in the same format with no schema change (RF10)', function () {
    $admin = adminActing();
    app(EditableUserFields::class)->register(new class extends UserField
    {
        public function name(): string
        {
            return 'name';
        }

        public function label(): string
        {
            return 'Nome';
        }

        public function rules(): array
        {
            return ['required', 'string', 'max:100'];
        }

        public function describe(mixed $old, mixed $new): string
        {
            return "Nome: {$old} → {$new}";
        }
    });
    $target = User::factory()->create(['name' => 'Antigo']);

    $response = patchUser($this, $target, ['changes' => ['name' => 'Novo', 'status' => 'inactive']])->assertOk();

    $logs = UserChangeLog::query()->orderBy('field')->get();
    expect($logs->pluck('field')->all())->toBe(['name', 'status'])
        ->and($logs->pluck('operation_id')->unique())->toHaveCount(1)
        ->and($logs[0]->old_value)->toBe('Antigo')->and($logs[0]->new_value)->toBe('Novo')
        ->and($logs[0]->actor_user_id)->toBe($admin->id)
        ->and($target->fresh()->name)->toBe('Novo')
        ->and(collect($response->json('history'))->pluck('description')->all())->toContain('Nome: Antigo → Novo');
});

test('the sheet carries the profile behind the tags: origin, since when, deactivation and last access', function () {
    adminActing();
    $applicant = Applicant::factory()->create();
    $target = User::factory()->create(['applicant_id' => $applicant->id, 'created_at' => '2026-03-10 12:00:00']);
    AuthenticatedSession::factory()->for($target)->create(['last_seen_at' => now()->subDays(9)]);
    AuthenticatedSession::factory()->for($target)->create(['last_seen_at' => now()->subDays(3), 'ended_at' => now()->subDays(3)]);

    $profile = $this->getJson('/admin/users/'.$target->id)->assertOk()->json('profile');

    expect($profile['applicant_id'])->toBe($applicant->id)
        ->and($profile['member_since'])->toStartWith('2026-03-10')
        ->and($profile['deactivated_at'])->toBeNull()
        ->and(Carbon::parse($profile['last_seen_at'])->diffInDays(now(), true))->toBeGreaterThan(2.9)->toBeLessThan(3.1);

    $this->travelTo(now()->subDay());
    patchUser($this, $target)->assertOk();
    $this->travelBack();
    $afterwards = $this->getJson('/admin/users/'.$target->id)->json('profile');

    expect(Carbon::parse($afterwards['deactivated_at'])->diffInHours(now(), true))->toBeGreaterThan(23)->toBeLessThan(25);
});

test('a member who never signed in, has no application and is active has an almost empty profile; the list stays lean', function () {
    adminActing();
    $target = User::factory()->create();
    $profile = $this->getJson('/admin/users/'.$target->id)->assertOk()->json('profile');

    expect($profile['applicant_id'])->toBeNull()->and($profile['last_seen_at'])->toBeNull()->and($profile['deactivated_at'])->toBeNull();
    $row = collect($this->getJson('/admin/users')->json('data'))->firstWhere('id', $target->id);
    expect(array_keys($row))->toBe(['id', 'name', 'status', 'member_type', 'row_version', 'last_seen_at'])
        ->and($row['last_seen_at'])->toBeNull();
});

test('the list carries each member\'s last access, from the most recent session', function () {
    adminActing();
    $target = User::factory()->create();
    AuthenticatedSession::factory()->for($target)->create(['last_seen_at' => now()->subDays(9)]);
    AuthenticatedSession::factory()->for($target)->create(['last_seen_at' => now()->subDays(2)]);

    $row = collect($this->getJson('/admin/users')->json('data'))->firstWhere('id', $target->id);

    expect(Carbon::parse($row['last_seen_at'])->diffInDays(now(), true))->toBeGreaterThan(1.9)->toBeLessThan(2.1);
});

function requestWithWebSession(User $user, ?int $authenticatedSessionId): Request
{
    $request = Request::create('/_test/guarded');
    $request->setLaravelSession(app('session')->driver('array'));
    // The array store is shared between calls: a request without a record must not inherit the previous one's.
    $authenticatedSessionId === null
        ? $request->session()->forget(AuthenticatedSession::SESSION_KEY)
        : $request->session()->put(AuthenticatedSession::SESSION_KEY, $authenticatedSessionId);
    $request->setUserResolver(fn () => $user);

    return $request;
}

test('a web session whose authentication record was ended stays dead after reactivation, even if it was established late', function () {
    $user = User::factory()->create();
    $ended = AuthenticatedSession::factory()->for($user)->create(['ended_at' => now(), 'end_reason' => 'user_deactivated']);
    $open = AuthenticatedSession::factory()->for($user)->create();
    $this->withHeaders(['Origin' => 'http://127.0.0.1:5173', 'Referer' => 'http://127.0.0.1:5173/gaydevs/platform/']);
    $as = fn (?int $record) => $this->flushSession()->actingAs($user, 'web')
        ->withSession($record === null ? [] : [AuthenticatedSession::SESSION_KEY => $record]);

    $as($ended->id)->getJson('/auth/session')->assertUnauthorized();
    Auth::forgetGuards();
    $as($open->id)->getJson('/auth/session')->assertOk();
    // Without a record (tokens, tests) nothing is judged here.
    $as(null)->getJson('/auth/session')->assertOk();
});

test('a public route treats an ended session as an anonymous visitor', function () {
    // Any public route: the rule is applied by the api group, not by the route or its controller.
    Route::middleware('api')->get('/testing/public-viewer', fn (Request $request) => [
        'viewer' => $request->user('sanctum')?->getAuthIdentifier(),
    ]);
    $user = User::factory()->create();
    $record = AuthenticatedSession::factory()->for($user)->create();
    $this->withHeaders(['Origin' => 'http://127.0.0.1:5173', 'Referer' => 'http://127.0.0.1:5173/gaydevs/platform/']);
    $visit = fn () => $this->actingAs($user, 'web')->withSession([AuthenticatedSession::SESSION_KEY => $record->id])
        ->getJson('/testing/public-viewer')->assertOk();

    $visit()->assertJsonPath('viewer', $user->id);

    $record->forceFill(['ended_at' => now(), 'end_reason' => 'user_deactivated'])->save();
    Auth::forgetGuards();
    $visit()->assertJsonPath('viewer', null);
});

test('a stale request that saw the account inactive does not end the sessions of a later sign-in', function () {
    $user = User::factory()->create();
    $fresh = AuthenticatedSession::factory()->for($user)->create();

    // The account was reactivated (and the member signed in) before this request's cleanup ran.
    app(AuthenticatedSessionManager::class)->terminateForInactiveUser(requestWithWebSession($user, $fresh->id), $user);
    expect($fresh->fresh()->ended_at)->toBeNull();

    $user->forceFill(['status' => User::STATUS_INACTIVE])->save();
    app(AuthenticatedSessionManager::class)->terminateForInactiveUser(requestWithWebSession($user, $fresh->id), $user);
    expect($fresh->fresh()->end_reason)->toBe('user_not_active');
});

test('deactivating expires personal access tokens, keeping their request history, so reactivation does not bring them back', function () {
    adminActing();
    $target = User::factory()->create();
    $token = $target->createToken('api')->accessToken;
    // The token was used before: request history points at it, which must not block the deactivation.
    VisitorObservation::factory()->create(['personal_access_token_id' => $token->id]);

    patchUser($this, $target)->assertOk();
    expect($target->tokens()->count())->toBe(1)
        ->and($token->fresh()->expires_at)->not->toBeNull()
        ->and($token->fresh()->expires_at->lte(now()))->toBeTrue();

    patchUser($this, $target->fresh(), ['changes' => ['status' => 'active']])->assertOk();
    expect($token->fresh()->expires_at->lte(now()))->toBeTrue();
});

test('a write whose authorizing credential ended after the route guards is refused inside the transaction', function () {
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $target = User::factory()->create();
    $service = app(UserChangeService::class);
    $apply = fn (Closure $credentialValid) => $service->apply(
        $target, $admin, ['status' => User::STATUS_INACTIVE], $target->fresh()->row_version, (string) Str::uuid(), null, $credentialValid,
    );

    expect(fn () => $apply(fn () => false))->toThrow(AccessDeniedHttpException::class);
    expect($target->fresh()->status)->toBe(User::STATUS_ACTIVE);

    expect($apply(fn () => true)['changed'])->toBeTrue();
});

test('an admin bearer token is checked inside the write and still works while valid', function () {
    $admin = User::factory()->create(['member_type' => MemberType::ADMIN]);
    $target = User::factory()->create();
    $plain = $admin->createToken('api')->plainTextToken;

    $this->withToken($plain)->patchJson('/admin/users/'.$target->id, [
        'changes' => ['status' => User::STATUS_INACTIVE],
        'expected_version' => $target->fresh()->row_version,
        'event_key' => (string) Str::uuid(),
    ])->assertOk();
    expect($target->fresh()->status)->toBe(User::STATUS_INACTIVE);
});
