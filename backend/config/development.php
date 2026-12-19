<?php

return [
    'seed_enabled' => (bool) env('DEVELOPMENT_SEED_ENABLED', false),

    // Local administrators created by the development seed. Comma-separated lists, set in the local .env only:
    // emails are required, names are optional and matched by position.
    'admin_emails' => (string) env('DEVELOPMENT_ADMIN_EMAILS', ''),
    'admin_names' => (string) env('DEVELOPMENT_ADMIN_NAMES', ''),
];
