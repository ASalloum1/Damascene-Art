<?php

namespace App\Mail;

use App\Models\OneTimeLink;
use App\Models\User;
use App\Services\Auth\CustomerActivationService;
use Illuminate\Mail\Mailables\Content;

/**
 * The link that confirms a customer's new email (ADR 0055), sent to that email. A mistyped address
 * can belong to anyone, so the email shows nothing about the account.
 */
class EmailChangeMail extends AccountMail
{
    protected const TEXTS = 'email_change';

    public function __construct(int $accountId, private readonly string $token)
    {
        parent::__construct($accountId);
    }

    public function content(): Content
    {
        return $this->linkTo('confirm-email', $this->token);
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
