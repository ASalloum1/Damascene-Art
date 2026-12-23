<?php

namespace App\Mail;

use App\Models\OneTimeLink;
use Illuminate\Mail\Mailables\Content;

/**
 * The link that activates a new customer's account (ADR 0055). Anyone can type any address into the
 * sign-up form, so the email shows nothing else that was typed there, the name included.
 */
class ActivationMail extends AccountMail
{
    protected const TEXTS = 'activation';

    public function __construct(?int $accountId, private readonly string $token)
    {
        parent::__construct($accountId);
    }

    public function content(): Content
    {
        // At 20px the Arabic title takes one line on a phone 360px wide. The English one is longer and takes two.
        return $this->linkTo('activate', $this->token)->with('titleSize', app()->getLocale() === 'ar' ? 20 : 24);
    }

    /** Also drops the email of a token that no link has, which CustomerActivationService queues on purpose. */
    protected function stillApplies(): bool
    {
        return OneTimeLink::findByToken(OneTimeLink::ACTIVATION, $this->token)?->isUsable() ?? false;
    }
}
