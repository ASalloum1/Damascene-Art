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
use Illuminate\Queue\Attributes\WithoutRelations;

/**
 * The invoice of an online order (#381). Checkout sends it, and nothing else sells through a Cart:
 * special and wholesale requests and branch sales have their own tables. Everything in it was
 * saved with the order, so sending it again gives the same invoice.
 */
class OrderInvoiceMail extends StoreMail
{
    /** Protected, so that views get only what content() gives them. */
    public function __construct(#[WithoutRelations] protected Cart $order)
    {
        $this->to($order->customer->user->email)->locale($order->language);
    }

    public function record(): string
    {
        return "order {$this->order->id}";
    }

    protected function stillApplies(): bool
    {
        return ! in_array(ApiPresenter::normalizeOrderStatus($this->order->status), ['cart', 'cancelled'], true);
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.invoice.subject', ['number' => ApiPresenter::orderNumber($this->order)]));
    }

    public function content(): Content
    {
        $order = $this->order->loadMissing(['productCarts.product', 'shipping', 'customer.user']);
        $totals = app(OrderTotals::class)->forCart($order);
        $shipping = $order->shipping;
        $user = $order->customer->user;
        $date = ($order->placed_at ?? $order->created_at)->setTimezone(BusinessDay::timezone());

        // PROTOTYPE: the only place that picks the design.
        return new Content(view: 'emails.order-invoice.'.config('mail.invoice_design'), with: [
            'number' => ApiPresenter::orderNumber($order),
            'date' => $date->locale(app()->getLocale())->isoFormat('D MMMM YYYY'),
            'recipient' => $shipping?->recipient_name ?: ApiPresenter::fullName($user->first_name, $user->last_name),
            'phone' => $shipping?->recipient_phone ?: ($order->secondary_phone ?: $user->phone),
            'address' => array_values(array_filter([$shipping?->street, $shipping?->city, $shipping?->zip_code, $this->country($shipping?->country)])),
            'products' => $order->productCarts->map($this->product(...))->all(),
            'totalRows' => $this->totalRows($totals, $order->coupon_name),
            'total' => $this->money($totals['total_price']),
            'shippingInTotal' => $totals['shipping_cost'] > 0,
            'payment' => $this->payment($order, $totals['shipping_cost'] > 0),
            'orderUrl' => Storefront::url("orders/{$order->id}"),
        ]);
    }

    /**
     * A line from before purchases were saved (ADR 0009) shows the product as it is now.
     *
     * @return array{name: string, quantity: int, unit_price: string, total: string, picture: ?string}
     */
    private function product(ProductCart $line): array
    {
        $bought = $line->product_snapshot ?? $line->product?->only(['name', 'english_name', 'image']) ?? [];
        $english = app()->getLocale() === 'en' ? ($bought['english_name'] ?? null) : null;

        return [
            'name' => $english ?: ($bought['name'] ?? __('emails.invoice.unknown_product')),
            'quantity' => (int) $line->count,
            'unit_price' => $this->money((float) ($bought['price'] ?? $line->sum_price / max(1, $line->count))),
            'total' => $this->money((float) $line->sum_price),
            'picture' => EmailPicture::jpeg($bought['image'] ?? null),
        ];
    }

    /**
     * What stands between the products and the total: nothing for most orders. Only orders from
     * before ADR 0046 have a shipping or wrapping fee inside their total.
     *
     * @param  array<string, float>  $totals
     * @return list<array{label: string, coupon: ?string, amount: string, saving: bool}>
     */
    private function totalRows(array $totals, ?string $coupon): array
    {
        $rows = [];
        foreach (['discount' => -$totals['discount'], 'shipping' => $totals['shipping_cost'], 'wrapping' => $totals['wrapping_cost']] as $kind => $amount) {
            if ($amount != 0) {
                $rows[] = [
                    'label' => __("emails.invoice.{$kind}"),
                    'coupon' => $kind === 'discount' ? $coupon : null,
                    'amount' => $this->money($amount),
                    'saving' => $amount < 0,
                ];
            }
        }

        return $rows === [] ? [] : [
            ['label' => __('emails.invoice.subtotal'), 'coupon' => null, 'amount' => $this->money($totals['subtotal']), 'saving' => false],
            ...$rows,
        ];
    }

    /**
     * An older order can have been paid in another way, or have its shipping fee inside the total;
     * the two sentences of today would be wrong for it.
     *
     * @return array{title: string, text: string}
     */
    private function payment(Cart $order, bool $shippingInTotal): array
    {
        $method = ApiPresenter::paymentMethod($order->payment_method);
        if ($shippingInTotal || $method['payment_method'] !== 'cash_on_delivery') {
            return [
                'title' => app()->getLocale() === 'en' ? $method['payment_method_label_en'] : $method['payment_method_label'],
                'text' => $shippingInTotal ? __('emails.invoice.with_shipping') : '',
            ];
        }

        return __('emails.invoice.'.(DomesticDelivery::includes($order) ? 'inside_syria' : 'outside_syria'));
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
