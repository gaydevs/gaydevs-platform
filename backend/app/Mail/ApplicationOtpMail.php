<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class ApplicationOtpMail extends Mailable
{
    public function __construct(public readonly string $code) {}

    public function envelope(): Envelope
    {
        // Same pattern as the member login e-mail: the code is visible right in the subject.
        return new Envelope(subject: "Seu código de candidatura gaydevs: {$this->code}");
    }

    public function content(): Content
    {
        return new Content(text: 'mail.application-otp');
    }
}
