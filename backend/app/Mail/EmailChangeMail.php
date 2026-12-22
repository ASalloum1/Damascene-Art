<?php

namespace App\Mail;

use App\Models\OneTimeLink;
use App\Models\User;
use App\Services\Auth\CustomerActivationService;
use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/**
 * The link that confirms a customer's new email (ADR 0055), sent to that email. A mistyped address
 * can belong to anyone, so the email shows nothing about the account.
 */
class EmailChangeMail extends StoreMail
{
    public function __construct(private readonly int $accountId, private readonly string $token) {}

    public function record(): string
    {
        return "account {$this->accountId}";
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.email_change.subject'));
    }

    public function content(): Content
    {
        // Behind the #, the token reaches neither a server log nor the Referer header.
        return new Content(view: 'emails.email-change', with: ['link' => Storefront::url('confirm-email').'#'.$this->token]);
    }

    /**
     * Drops the email to an address that another account has for good: its owner hears nothing, and
     * the customer's page shows the same as for any address. Also drops a token that no link has.
     */
    protected function stillApplies(): bool
    {
        $link = OneTimeLink::findByToken(OneTimeLink::EMAIL_CHANGE, $this->token);

        return $link !== null && $link->isUsable()
            && User::whoseEmailIs($link->email)->get()->every(CustomerActivationService::givesWay(...));
    }
}
