<?php

namespace App\Mail;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Services\customers\OrderTotals;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use App\Support\Countries;
use App\Support\DomesticDelivery;
use App\Support\EmailPicture;
use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/**
 * The invoice of an online order (#381). Everything in it was saved with the order at checkout,
 * so sending it again later gives the same invoice. Only a photo deleted since then is left out.
 */
class OrderInvoiceMail extends StoreMail
{
    /** Protected, so that views get only what content() gives them. */
    public function __construct(protected Cart $order)
    {
        $this->to($order->customer->user->email);
    }

    public function record(): string
    {
        return "order {$this->order->id}";
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.invoice.subject', ['number' => ApiPresenter::orderNumber($this->order)]));
    }

    public function content(): Content
    {
        $order = $this->order->loadMissing(['productCarts', 'shipping']);
        $totals = app(OrderTotals::class)->forCart($order);
        $shipping = $order->shipping;

        // PROTOTYPE: the only place that picks the design.
        return new Content(view: 'emails.order-invoice.'.config('mail.invoice_design'), with: [
            'number' => ApiPresenter::orderNumber($order),
            'date' => $order->placed_at->setTimezone(BusinessDay::timezone())->locale(app()->getLocale())->isoFormat('D MMMM YYYY'),
            'recipient' => $shipping?->recipient_name,
            'phone' => $shipping?->recipient_phone,
            'address' => array_values(array_filter([$shipping?->street, $shipping?->city, $shipping?->zip_code, $this->country($shipping?->country)])),
            'products' => $order->productCarts->map($this->product(...))->all(),
            'subtotal' => $this->money($totals['subtotal']),
            'discount' => $totals['discount'] > 0 ? $this->money(-$totals['discount']) : null,
            'coupon' => $order->coupon_name,
            'total' => $this->money($totals['total_price']),
            'payment' => DomesticDelivery::includes($order) ? 'inside_syria' : 'outside_syria',
            'orderUrl' => Storefront::url("orders/{$order->id}"),
        ]);
    }

    /** @return array{name: string, quantity: int, unit_price: string, total: string, picture: ?string} */
    private function product(ProductCart $line): array
    {
        $bought = $line->product_snapshot ?? [];
        $english = app()->getLocale() === 'en' ? ($bought['english_name'] ?? null) : null;

        return [
            'name' => $english ?: ($bought['name'] ?? "#{$line->product_id}"),
            'quantity' => (int) $line->count,
            'unit_price' => $this->money((float) ($bought['price'] ?? $line->sum_price / max(1, $line->count))),
            'total' => $this->money((float) $line->sum_price),
            'picture' => EmailPicture::jpeg($bought['image'] ?? null),
        ];
    }

    /** Older addresses hold the country as the customer typed it (ADR 0050). */
    private function country(?string $country): ?string
    {
        return Countries::names()[$country][app()->getLocale()] ?? $country;
    }

    /** Dollar first, in both languages (ADR 0037). */
    private function money(float $amount): string
    {
        return ($amount < 0 ? '−$' : '$').number_format(abs($amount), 2);
    }
}
