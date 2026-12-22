<?php

namespace App\Mail;

use App\Support\ApiPresenter;
use App\Support\EmailText;
use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/**
 * Tells the customer that the store cancelled their order (#382). It names nobody and gives no
 * reason, because the store records none. A refused delivery and a return send nothing.
 */
class OrderCancelledMail extends OrderMail
{
    /** The older status route can open a cancelled order again. */
    protected function stillApplies(): bool
    {
        return ApiPresenter::normalizeOrderStatus($this->order->status) === 'cancelled';
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.order_cancelled.subject', ['number' => EmailText::plain(ApiPresenter::orderNumber($this->order))]));
    }

    public function content(): Content
    {
        return new Content(view: 'emails.order-cancelled', with: [
            'number' => EmailText::plain(ApiPresenter::orderNumber($this->order)),
            'link' => Storefront::url("orders/{$this->order->id}"),
        ]);
    }
}
