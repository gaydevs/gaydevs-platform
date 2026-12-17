<?php

use App\Enums\OtpPurpose;
use App\Models\OtpRequest;
use App\Models\User;
use App\Models\VisitorObservation;
use App\Services\OtpPrimitives;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;

uses(RefreshDatabase::class);

function issueLoginCodes(User $user, iterable $codes): void
{
    $observation = VisitorObservation::factory()->create();
    foreach ($codes as $code) {
        app(OtpPrimitives::class)->create(['user_id' => $user->id, 'purpose' => OtpPurpose::Login, 'email' => $user->email], $observation, (string) $code);
    }
}

function loginHistory(User $user)
{
    return OtpRequest::query()->where('purpose', OtpPurpose::Login)->where('user_id', $user->id);
}

test('a new code never repeats one issued before to the same subject', function () {
    config(['passwordless.otp.digits' => 1]);
    $user = User::factory()->create();
    issueLoginCodes($user, range(0, 8));

    expect(app(OtpPrimitives::class)->generate(loginHistory($user)))->toBe('9');

    issueLoginCodes($user, ['9']);
    expect(fn () => app(OtpPrimitives::class)->generate(loginHistory($user)))->toThrow(RuntimeException::class);
});

test('codes issued to another subject do not count', function () {
    config(['passwordless.otp.digits' => 1]);
    $other = User::factory()->create();
    issueLoginCodes($other, range(0, 9));

    expect(app(OtpPrimitives::class)->generate(loginHistory(User::factory()->create())))->toMatch('/^\d$/');
});

test('checking a long history does not hash-compare each code issued before', function () {
    $user = User::factory()->create();
    issueLoginCodes($user, range(100000, 100029));
    Hash::partialMock()->shouldReceive('check')->never();

    expect(app(OtpPrimitives::class)->generate(loginHistory($user)))->toMatch('/^\d{6}$/');
});

test('codes stored before fingerprints existed are still never repeated', function () {
    config(['passwordless.otp.digits' => 1]);
    $user = User::factory()->create();
    foreach (range(0, 9) as $code) {
        OtpRequest::factory()->for($user)->create(['code_hash' => Hash::make((string) $code), 'code_fingerprint' => null]);
    }

    expect(fn () => app(OtpPrimitives::class)->generate(loginHistory($user)))->toThrow(RuntimeException::class);
});
