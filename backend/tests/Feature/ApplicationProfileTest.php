<?php

use App\Services\ApplicationProfileUrl;
use Illuminate\Validation\ValidationException;

test('handles and pasted profile URLs normalize to the approved hosts', function () {
    $urls = app(ApplicationProfileUrl::class);
    expect($urls->normalize('linkedin', 'https://www.linkedin.com/in/test-person/'))->toBe('https://linkedin.com/in/test-person')
        ->and($urls->normalize('github', '@test-person'))->toBe('https://github.com/test-person')
        ->and($urls->normalize('instagram', 'instagram.com/test.person/'))->toBe('https://instagram.com/test.person');
});

test('the https scheme is accepted in any letter case', function (string $network, string $url, string $expected) {
    expect(app(ApplicationProfileUrl::class)->normalize($network, $url))->toBe($expected);
})->with([
    ['linkedin', 'HTTPS://linkedin.com/in/test-person', 'https://linkedin.com/in/test-person'],
    ['github', 'Https://GitHub.com/test-person', 'https://github.com/test-person'],
    ['instagram', 'hTtPs://www.instagram.com/test.person/', 'https://instagram.com/test.person'],
]);

test('an http scheme stays refused in any letter case', function (string $url) {
    expect(fn () => app(ApplicationProfileUrl::class)->normalize('github', $url))->toThrow(ValidationException::class);
})->with(['HTTP://github.com/test', 'Http://github.com/test']);

test('profile validation rejects invalid schemes hosts credentials ports and paths', function (string $url) {
    expect(fn () => app(ApplicationProfileUrl::class)->normalize('github', $url))->toThrow(ValidationException::class);
})->with(['http://github.com/test', 'https://github.com.example.test/test', 'https://user@github.com/test', 'https://github.com:443/test', 'https://github.com/test/repo', 'https://github.com/test?x=1', 'https://github.com/%2e%2e', 'https://github.com/login', 'https://127.0.0.1/test']);
