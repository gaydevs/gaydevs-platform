<?php

namespace Database\Seeders\Support;

use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Date;

/** Moves the application's clock for a seed step, so what the system writes (events, votes, sessions) is dated then. */
final class Clock
{
    public static function at(?CarbonInterface $moment): void
    {
        Carbon::setTestNow($moment);
        CarbonImmutable::setTestNow($moment);
        Date::setTestNow($moment);
    }

    /** Runs the callback with the clock at the moment, then puts the real time back. */
    public static function during(CarbonInterface $moment, callable $callback): mixed
    {
        self::at($moment);
        try {
            return $callback();
        } finally {
            self::at(null);
        }
    }
}
