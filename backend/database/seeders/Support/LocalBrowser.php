<?php

namespace Database\Seeders\Support;

use App\Models\User;
use Illuminate\Cache\ArrayStore;
use Illuminate\Cache\RateLimiter;
use Illuminate\Cache\Repository;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter as RateLimiterFacade;
use Illuminate\Support\Facades\Session;
use RuntimeException;

/**
 * A browser inside the seed: sends requests through the application's own HTTP kernel (routes, middleware, CSRF,
 * cookies, sessions, visitor tracking and OTP sign-in), so the data it leaves is the data the system itself writes.
 * Used by the local development seeds only; each instance is one browser with its own cookies and IP address.
 */
final class LocalBrowser
{
    /** @var array<string, self> */
    private static array $signedIn = [];

    private static int $nextHost = 10;

    /** @var array<string, string> */
    private array $cookies = [];

    private ?string $code = null;

    public function __construct(private readonly string $ip, private readonly string $userAgent = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 gdev-dev-seed')
    {
        // Sending the sign-in code needs a sender; the local .env often leaves it empty.
        if (blank(config('mail.from.address'))) {
            config(['mail.from.address' => 'dev@example.test']);
        }
    }

    /** A new browser with its own address from the documentation range (TEST-NET-3, never routable). */
    public static function anonymous(?string $userAgent = null): self
    {
        return new self('203.0.113.'.(self::$nextHost++ % 250 + 1), $userAgent ?? 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 gdev-dev-seed');
    }

    /** The browser where the user is signed in with the e-mail code, signing in on first use. */
    public static function as(User $user): self
    {
        if (! isset(self::$signedIn[$user->id])) {
            $browser = self::anonymous();
            $browser->signIn($user);
            self::$signedIn[$user->id] = $browser;
        }

        return self::$signedIn[$user->id];
    }

    /**
     * How a seed runs its traffic. Its sign-ins hash dozens of one-time codes: the cost factor goes down and back up
     * after it. They also go through the real rate limits, which live in the database and add up across restarts and
     * manual sign-ins: the seed counts its own requests in memory, so the real counters neither block it nor move.
     * Since the e-mail budget is one of those counters, nothing the seed sends may leave: its mail stays in memory too.
     */
    public static function duringSeed(callable $callback): mixed
    {
        $hasher = app('hash')->driver('bcrypt');
        $before = (int) config('hashing.bcrypt.rounds', 12);
        $limiter = app(RateLimiter::class);
        $mailer = config('mail.default');
        $hasher->setRounds(4);
        config(['mail.default' => 'array']);
        self::useRateLimiter(new RateLimiter(new Repository(new ArrayStore)));
        try {
            return $callback();
        } finally {
            $hasher->setRounds($before);
            config(['mail.default' => $mailer]);
            self::useRateLimiter($limiter);
        }
    }

    private static function useRateLimiter(RateLimiter $limiter): void
    {
        app()->instance(RateLimiter::class, $limiter);
        RateLimiterFacade::clearResolvedInstance(RateLimiter::class);
    }

    public static function forgetAll(): void
    {
        self::$signedIn = [];
    }

    public function signIn(User $user): void
    {
        $this->get('/sanctum/csrf-cookie');
        $challenge = $this->post('/auth/otp', ['user_id' => $user->id]);
        $this->post('/auth/verify', ['otp_request_id' => $challenge['otp_request_id'], 'code' => $this->code ?? throw new RuntimeException('The sign-in code was not sent.')]);
    }

    /** @return array<string, mixed> */
    public function get(string $uri): array
    {
        return $this->send('GET', $uri);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function post(string $uri, array $data = []): array
    {
        return $this->send('POST', $uri, $data);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function patch(string $uri, array $data = []): array
    {
        return $this->send('PATCH', $uri, $data);
    }

    /** @return array<string, mixed> */
    public function delete(string $uri): array
    {
        return $this->send('DELETE', $uri);
    }

    /** Sends the request, failing loudly on an error answer unless the status is in $accept. @return array<string, mixed> */
    public function send(string $method, string $uri, array $data = [], array $accept = []): array
    {
        $origin = $this->origin();
        $server = [
            'REMOTE_ADDR' => $this->ip, 'HTTP_USER_AGENT' => $this->userAgent, 'HTTP_ACCEPT' => 'application/json',
            'HTTP_ACCEPT_LANGUAGE' => 'pt-BR,pt;q=0.9', 'CONTENT_TYPE' => 'application/json', 'HTTP_ORIGIN' => $origin, 'HTTP_REFERER' => $origin.'/',
        ];
        $request = Request::create($uri, $method, [], $this->cookies, [], $server, $data === [] ? null : json_encode($data, JSON_THROW_ON_ERROR));
        if (isset($this->cookies['XSRF-TOKEN'])) {
            $request->headers->set('X-XSRF-TOKEN', $this->cookies['XSRF-TOKEN']);
        }

        $this->code = null;
        Event::listen(MessageSending::class, function (MessageSending $event): void {
            if (preg_match('/\b(\d{6})\b/', (string) $event->message->getSubject(), $match) === 1) {
                $this->code = $match[1];
            }
        });
        $original = app()->bound('request') ? app('request') : null;
        // One process serves many "browsers": nothing of the previous request may leak into the next.
        Auth::forgetGuards();
        Session::forgetDrivers();
        app()->forgetInstance('auth.driver');
        app()->forgetInstance('session.store');
        app()->forgetScopedInstances();
        try {
            $kernel = app(Kernel::class);
            $response = $kernel->handle($request);
            $kernel->terminate($request, $response);
        } finally {
            Event::forget(MessageSending::class);
            if ($original !== null) {
                app()->instance('request', $original);
            }
        }

        foreach ($response->headers->getCookies() as $cookie) {
            if ($cookie->getValue() === null || $cookie->getValue() === '') {
                unset($this->cookies[$cookie->getName()]);
            } else {
                $this->cookies[$cookie->getName()] = $cookie->getValue();
            }
        }
        $status = $response->getStatusCode();
        if ($status >= 400 && ! in_array($status, $accept, true)) {
            throw new RuntimeException("{$method} {$uri} answered {$status}: ".substr((string) $response->getContent(), 0, 300));
        }
        $json = json_decode((string) $response->getContent(), true);

        return array_merge(is_array($json) ? $json : [], ['_status' => $status]);
    }

    private function origin(): string
    {
        $url = parse_url((string) config('app.frontend_url', 'http://localhost:5173'));

        return ($url['scheme'] ?? 'http').'://'.($url['host'] ?? 'localhost').(isset($url['port']) ? ':'.$url['port'] : '');
    }
}
