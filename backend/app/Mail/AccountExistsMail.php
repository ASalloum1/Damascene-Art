<?php

namespace App\Mail;

use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** Tells the owner of an active account that someone signed up with their address (ADR 0055). */
class AccountExistsMail extends StoreMail
{
    public function __construct(private readonly int $accountId) {}

    public function record(): string
    {
        return "account {$this->accountId}";
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.account_exists.subject'));
    }

    public function content(): Content
    {
        return new Content(view: 'emails.account-exists', with: [
            'link' => Storefront::url('login'),
            'forgotPassword' => Storefront::url('forgot-password'),
        ]);
    }
}
