<?php

namespace App\Mail;

use App\Services\Auth\PasswordResetLink;
use Illuminate\Mail\Mailables\Content;

/** The link a customer who forgot the password opens to choose a new one (ADR 0055). */
class PasswordResetMail extends AccountMail
{
    protected const TEXTS = 'password_reset';

    public function __construct(private readonly PasswordResetLink $link)
    {
        parent::__construct($link->accountId);
    }

    public function content(): Content
    {
        return $this->linkTo('reset-password', $this->link->sealed());
    }

    /** Also drops the email of an address that must get none, queued on purpose, and one whose link is no longer valid. */
    protected function stillApplies(): bool
    {
        return $this->link->account() !== null;
    }
}
