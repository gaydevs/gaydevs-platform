<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class ApplicationSubmittedMail extends Mailable
{
    /** @param list<string> $reviewUrls one admin link per pending application (no personal data) */
    public function __construct(public readonly array $reviewUrls) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Candidaturas gaydevs para avaliar: '.count($this->reviewUrls));
    }

    public function content(): Content
    {
        return new Content(text: 'mail.application-submitted');
    }
}
