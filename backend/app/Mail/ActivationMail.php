<?php

namespace App\Mail;

use App\Models\OneTimeLink;
use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/**
 * The link that activates a new customer's account (ADR 0055). Anyone can type any address into the
 * sign-up form, so the email shows nothing else that was typed there, the name included.
 */
class ActivationMail extends StoreMail
{
    public function __construct(private readonly ?int $accountId, private readonly string $token) {}

    public function record(): string
    {
        return $this->accountId === null ? 'no account' : "account {$this->accountId}";
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.activation.subject'));
    }

    public function content(): Content
    {
        // Behind the #, the token reaches neither a server log nor the Referer header.
        return new Content(view: 'emails.activation', with: ['link' => Storefront::url('activate').'#'.$this->token]);
    }

    /** Also drops the email of a token that no link has, which CustomerActivationService queues on purpose. */
    protected function stillApplies(): bool
    {
        return OneTimeLink::findByToken(OneTimeLink::ACTIVATION, $this->token)?->isUsable() ?? false;
    }
}
