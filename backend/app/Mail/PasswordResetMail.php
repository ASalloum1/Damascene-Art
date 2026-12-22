<?php

namespace App\Mail;

use App\Services\Auth\PasswordResetLink;
use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** The link a customer who forgot the password opens to choose a new one (ADR 0055). */
class PasswordResetMail extends StoreMail
{
    public function __construct(private readonly PasswordResetLink $link) {}

    public function record(): string
    {
        return $this->link->accountId === null ? 'no account' : "account {$this->link->accountId}";
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.password_reset.subject'));
    }

    public function content(): Content
    {
        // Behind the #, the link's secret reaches neither a server log nor the Referer header.
        return new Content(view: 'emails.password-reset', with: ['link' => Storefront::url('reset-password').'#'.$this->link->sealed()]);
    }

    /** Also drops the email of an address that must get none, queued on purpose, and one whose link is no longer valid. */
    protected function stillApplies(): bool
    {
        return $this->link->account() !== null;
    }
}
