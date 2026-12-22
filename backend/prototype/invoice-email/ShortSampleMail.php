<?php

namespace Prototype\InvoiceEmail;

use App\Mail\StoreMail;
use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/** PROTOTYPE: a title, two sentences and a button, as the emails after the invoice will be. */
class ShortSampleMail extends StoreMail
{
    public function __construct(protected string $number, protected int $orderId) {}

    public function record(): string
    {
        return "order {$this->orderId}";
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: app()->getLocale() === 'ar' ? "تم إلغاء طلبك {$this->number}" : "Your order {$this->number} was cancelled");
    }

    public function content(): Content
    {
        $number = '<bdi dir="ltr">'.e($this->number).'</bdi>';
        [$title, $first, $second] = app()->getLocale() === 'ar'
            ? ['تم إلغاء طلبك', "ألغينا طلبك رقم {$number}، ولا يترتب عليك دفع أي مبلغ.", 'إذا كان لديك سؤال، تواصل معنا.']
            : ['Your order was cancelled', "We cancelled your order {$number}. You have nothing to pay.", 'If you have a question, contact us.'];

        return new Content(view: 'emails.short-sample', with: [
            'title' => $title, 'first' => $first, 'second' => $second, 'orderUrl' => Storefront::url("orders/{$this->orderId}"),
        ]);
    }
}
