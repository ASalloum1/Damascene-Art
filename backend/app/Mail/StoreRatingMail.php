<?php

namespace App\Mail;

use App\Services\customers\CustomerReviewService;
use App\Support\ApiPresenter;
use App\Support\EmailText;
use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/**
 * Asks the customer, once and with no reminder, to rate the store after a delivery (#382). The
 * button opens the storefront's rating window for this order (ADR 0031).
 */
class StoreRatingMail extends OrderMail
{
    /** Dropped when the order is rated, or no longer counts as received, before the email leaves. */
    protected function stillApplies(): bool
    {
        return app(CustomerReviewService::class)->canRateStore($this->order->customer, $this->order->id);
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.store_rating.subject', ['number' => EmailText::plain(ApiPresenter::orderNumber($this->order))]));
    }

    public function content(): Content
    {
        return new Content(view: 'emails.store-rating', with: [
            'number' => EmailText::plain(ApiPresenter::orderNumber($this->order)),
            'link' => Storefront::url("orders/{$this->order->id}?rate=store"),
        ]);
    }
}
