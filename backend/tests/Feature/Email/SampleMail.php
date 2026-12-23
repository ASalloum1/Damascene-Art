<?php

namespace Tests\Feature\Email;

use App\Mail\StoreMail;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Support\Facades\Cache;

/** An email that uses every shared part: the button, a picture, and the check at send time. */
class SampleMail extends StoreMail
{
    public function __construct(public readonly string $label = 'View order', public readonly ?string $picture = null) {}

    public function record(): string
    {
        return 'order 12';
    }

    protected function stillApplies(): bool
    {
        return ! Cache::get('order 12 cancelled');
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: app()->getLocale() === 'ar' ? 'طلبك' : 'Your order');
    }

    public function content(): Content
    {
        return new Content(view: 'email-tests::layout-sample');
    }
}
