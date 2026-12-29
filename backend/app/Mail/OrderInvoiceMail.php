<?php

namespace App\Mail;

use App\Models\ProductCart;
use App\Services\customers\OrderTotals;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use App\Support\Countries;
use App\Support\DomesticDelivery;
use App\Support\EmailText;
use App\Support\Storefront;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

/**
 * The invoice of an online order (#381). Checkout sends it. Everything in it was saved with the
 * order, so sending it again gives the same invoice. One line follows the order: abroad, the
 * promise to contact the customer ends when the order leaves.
 */
class OrderInvoiceMail extends OrderMail
{
    protected function stillApplies(): bool
    {
        return ! in_array(ApiPresenter::normalizeOrderStatus($this->order->status), ['cart', 'cancelled'], true);
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('emails.invoice.subject', ['number' => EmailText::plain(ApiPresenter::orderNumber($this->order))]));
    }

    public function content(): Content
    {
        $order = $this->order->loadMissing(['productCarts.product', 'shipping', 'customer.user']);
        $totals = app(OrderTotals::class)->forCart($order);
        $shipping = $order->shipping;
        $user = $order->customer->user;
        $date = ($order->placed_at ?? $order->created_at)->setTimezone(BusinessDay::timezone());

        $total = $this->money($totals['total_price']);
        $method = ApiPresenter::paymentMethod($order->payment_method);
        // Abroad the store still has to agree on shipping and payment with the customer. An older
        // order can have been paid in another way, or have its shipping inside the total.
        $abroad = $method['payment_method'] === 'cash_on_delivery' && $totals['shipping_cost'] == 0 && ! DomesticDelivery::includes($order);

        return new Content(view: 'emails.order-invoice', with: [
            'preview' => __('emails.invoice.'.($abroad ? 'preview_abroad' : 'preview'), ['total' => EmailText::plain($total)]),
            'number' => ApiPresenter::orderNumber($order),
            // «كانون الأول», as on the site, not «ديسمبر».
            'date' => $date->locale(app()->getLocale() === 'ar' ? 'ar_SY' : 'en')->isoFormat('D MMMM YYYY'),
            'recipient' => $shipping?->recipient_name ?: ApiPresenter::fullName($user->first_name, $user->last_name),
            'phone' => $shipping?->recipient_phone ?: ($order->secondary_phone ?: $user->phone),
            'address' => array_values(array_filter([$shipping?->street, $shipping?->city, $shipping?->zip_code, $this->country($shipping?->country)])),
            'products' => $order->productCarts->map($this->product(...))->all(),
            'totalRows' => $this->totalRows($totals, $order->coupon_name),
            'total' => $total,
            'shippingInTotal' => $totals['shipping_cost'] > 0,
            'payment' => match (true) {
                ! $abroad => $method[app()->getLocale() === 'en' ? 'payment_method_label_en' : 'payment_method_label'],
                in_array(ApiPresenter::normalizeOrderStatus($order->status), ['new', 'processing'], true) => __('emails.invoice.contact_abroad'),
                default => null,
            },
            'orderUrl' => Storefront::url("orders/{$order->id}"),
        ]);
    }

    /**
     * A line from before purchases were saved (ADR 0009) shows the product as it is now.
     *
     * @return array{name: string, quantity: int, unit_price: string, total: string}
     */
    private function product(ProductCart $line): array
    {
        $bought = $line->product_snapshot ?? $line->product?->only(['name', 'english_name']) ?? [];
        $english = app()->getLocale() === 'en' ? ($bought['english_name'] ?? null) : null;

        return [
            'name' => $english ?: ($bought['name'] ?? __('emails.invoice.unknown_product')),
            'quantity' => (int) $line->count,
            'unit_price' => $this->money((float) ($bought['price'] ?? $line->sum_price / max(1, $line->count))),
            'total' => $this->money((float) $line->sum_price),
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

    /** Older addresses hold the country as the customer typed it (ADR 0050). */
    private function country(?string $country): ?string
    {
        return Countries::names()[$country][app()->getLocale()] ?? $country;
    }

    /** $95 and $1,310.50, dollar first in both languages (ADR 0037), as `money` in lib/money.tsx of the customer site. */
    private function money(float $amount): string
    {
        return ($amount < 0 ? '−$' : '$').preg_replace('/\.00$/', '', number_format(abs($amount), 2));
    }
}
