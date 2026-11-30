<?php

namespace App\Support;

use Illuminate\Http\Request;

/**
 * Single source of the application (candidate + admin review) paths treated as private:
 * JSON errors without debug data, no-store cache, no user agent or referer in visitor observations.
 */
final class ApplicationPaths
{
    /** API routes: candidate flow (applications/*) and admin review (applications, applications/{id}...). */
    public const API = ['applications', 'applications/*'];

    /** Frontend pages whose URL may carry candidate data (sent as Referer). */
    private const PAGE_PATTERN = '#/(?:apply|applicants|onboarding)(?:/|$)#';

    public static function isApi(Request $request): bool
    {
        return $request->is(...self::API);
    }

    public static function isPrivatePage(?string $path): bool
    {
        return is_string($path) && preg_match(self::PAGE_PATTERN, $path) === 1;
    }
}
