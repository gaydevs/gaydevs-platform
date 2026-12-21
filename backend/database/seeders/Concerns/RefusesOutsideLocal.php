<?php

namespace Database\Seeders\Concerns;

use RuntimeException;

/** Development seeds create fictitious accounts and demo data, so they only run in the local environment. */
trait RefusesOutsideLocal
{
    protected function refuseOutsideLocal(): void
    {
        if (! app()->environment('local')) {
            throw new RuntimeException(static::class.' only runs in the local environment.');
        }
    }
}
