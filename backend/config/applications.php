<?php

return [
    'support_whatsapp' => env('WHATSAPP_SUPPORT'),
    'turnstile' => [
        'test_mode' => env('TURNSTILE_TEST_MODE', false),
        'sitekey' => env('TURNSTILE_SITEKEY'),
        'secret' => env('TURNSTILE_SECRET'),
        'hostname' => env('TURNSTILE_HOSTNAME'),
        'action' => env('TURNSTILE_ACTION', 'application_otp'),
    ],
    'limits' => [
        'cooldown' => (int) env('APPLICATION_OTP_COOLDOWN', 60),
        'email_hour' => (int) env('APPLICATION_OTP_EMAIL_HOUR', 5),
        'start_ip_hour' => (int) env('APPLICATION_START_IP_HOUR', 20),
        'ip_hour' => (int) env('APPLICATION_OTP_IP_HOUR', 10),
        'otp_day' => (int) env('APPLICATION_OTP_DAY', 50),
        'verify_ip_hour' => (int) env('APPLICATION_VERIFY_IP_HOUR', 20),
        'attempts' => (int) env('APPLICATION_OTP_ATTEMPTS', 5),
        'mail_day' => (int) env('APPLICATION_MAIL_DAY', 100),
    ],
    'session' => [
        'idle_days' => (int) env('APPLICATION_SESSION_IDLE_DAYS', 30),
        'absolute_days' => (int) env('APPLICATION_SESSION_ABSOLUTE_DAYS', 90),
        // Marca o cookie do candidato como Secure. O padrão é true; só desenvolvimento por HTTP fora de
        // localhost (ex.: celular na LAN) desliga. Produção com false deixa o cadastro indisponível.
        'secure' => filter_var(env('APPLICATION_COOKIE_SECURE', true), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) ?? true,
    ],
];
