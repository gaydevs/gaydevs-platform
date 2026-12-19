<?php

namespace App\Services;

use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ApplicationAvailability
{
    public function ensure(): void
    {
        $turnstile = config('applications.turnstile');
        if (blank($turnstile['sitekey']) || blank($turnstile['secret']) || blank($turnstile['hostname'])
            || blank($turnstile['action']) || ! filter_var(config('mail.from.address'), FILTER_VALIDATE_EMAIL)
            || ! preg_match('/^\+?[1-9][0-9]{7,14}$/D', (string) config('applications.support_whatsapp'))
            || blank(config('app.key'))
            || ! ApplicationTurnstile::credentialsAllowed()
            || ! self::frontendUrlConfigured((string) config('app.frontend_url'))
            || ! app(ApplicationTerms::class)->synchronized()
            || ! self::mailDelivers()
            || (app()->environment('production') && (
                ! app(ApplicationTerms::class)->finalized()
                || config('applications.turnstile.test_mode')
                || ! config('applications.session.secure', true)
            ))) {
            Log::channel('operational')->error('applications.configuration_invalid');
            throw new HttpException(503, 'Cadastro temporariamente indisponível.');
        }
    }

    // A bare slash leaves no base for the review link, so it counts as empty.
    public static function frontendUrlConfigured(string $url): bool
    {
        return rtrim(trim($url), '/') !== '';
    }

    /**
     * In production, every mailer that may send an e-mail must deliver it: the default and, for failover and
     * round-robin mailers, each mailer they may fall back to. A log or array transport there would report a code as
     * sent while nobody receives it. Outside production the log mailer stays available for isolated QA.
     */
    public static function mailDelivers(): bool
    {
        return ! app()->environment('production') || self::delivers((string) config('mail.default'), []);
    }

    private static function delivers(string $mailer, array $seen): bool
    {
        $config = config("mail.mailers.{$mailer}");
        if (! is_array($config) || in_array($mailer, $seen, true)) {
            return false;
        }
        $transport = $config['transport'] ?? null;
        if (in_array($transport, ['failover', 'roundrobin'], true)) {
            $mailers = $config['mailers'] ?? [];

            return $mailers !== [] && collect($mailers)->every(fn ($inner): bool => self::delivers((string) $inner, [...$seen, $mailer]));
        }

        return is_string($transport) && ! in_array($transport, ['log', 'array'], true);
    }

    public function whatsapp(): string
    {
        return 'https://wa.me/'.ltrim((string) config('applications.support_whatsapp'), '+');
    }
}
