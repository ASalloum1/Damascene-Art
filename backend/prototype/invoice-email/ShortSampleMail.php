<?php

namespace Prototype\InvoiceEmail;

use App\Mail\StoreMail;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** PROTOTYPE: the activation email in the design being shown, with a link that activates nothing. */
class ShortSampleMail extends StoreMail
{
    public function record(): string
    {
        return 'no account';
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.activation.subject'));
    }

    public function content(): Content
    {
        return new Content(view: 'short-sample');
    }
}
