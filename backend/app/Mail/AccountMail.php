<?php

namespace App\Mail;

use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** An email about a customer's account (ADR 0055). Its subject is also the title inside it. */
abstract class AccountMail extends StoreMail
{
    /** Its texts in lang/{ar,en}/emails.php. */
    protected const TEXTS = '';

    /** Protected, so that views get only what content() gives them. Null when no account may get the email. */
    public function __construct(protected ?int $accountId) {}

    public function record(): string
    {
        return $this->accountId === null ? 'no account' : "account {$this->accountId}";
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.'.static::TEXTS.'.subject'));
    }

    /** The email whose one button opens $page. Behind the #, the secret reaches neither a server log nor the Referer header. */
    protected function linkTo(string $page, string $secret): Content
    {
        return new Content(view: 'emails.account-link', with: [
            'texts' => 'emails.'.static::TEXTS,
            'link' => Storefront::url($page).'#'.$secret,
        ]);
    }
}
