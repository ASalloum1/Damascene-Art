<?php

namespace App\Mail;

use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;

/** Tells the owner of an active account that someone signed up with their address (ADR 0055). */
class AccountExistsMail extends AccountMail
{
    protected const TEXTS = 'account_exists';

    public function content(): Content
    {
        return new Content(view: 'emails.account-exists', with: [
            'link' => Storefront::url('login'),
            'forgotPassword' => Storefront::url('forgot-password'),
        ]);
    }
}
