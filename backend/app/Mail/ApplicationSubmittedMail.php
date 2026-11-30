<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** Daily notice to the admin: how many applications were submitted and the link to the review queue, no personal data. */
class ApplicationSubmittedMail extends Mailable
{
    public function __construct(public readonly int $count, public readonly string $queueUrl) {}

    /** Subject and first sentence of the body. */
    public function headline(): string
    {
        return $this->count === 1 ? 'Um candidato submeteu uma candidatura' : $this->count.' candidatos submeteram candidaturas';
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: $this->headline());
    }

    public function content(): Content
    {
        return new Content(text: 'mail.application-submitted', with: ['headline' => $this->headline()]);
    }
}
