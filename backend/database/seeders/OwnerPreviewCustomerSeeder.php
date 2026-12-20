<?php

namespace Database\Seeders;

use App\Models\Address;
use App\Models\Cart;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\WishList;
use App\Services\customers\CartPricingService;
use App\Services\customers\ShippingQuoteService;
use App\Support\ApiPresenter;
use Illuminate\Database\Seeder;

/**
 * Preview data for the owner's eye comparison: customer1@example.com gets an order in every
 * stage, several saved products and several addresses, on top of DatabaseSeeder's rows
 * (CustomerActivitySeeder already gives her the delivered order, one address and one saved
 * product). The customer E2E stack runs it after its usual seeders only when
 * OWNER_PREVIEW_SEED=1 (frontend/customer-guest/scripts/e2e-stack.js); E2E runs never set it.
 *
 * Orders use catalog price × count and a coupon by CartPricingService. The returned order keeps
 * its historical fee, while the shipped order shows a separate courier payment. The model records the
 * stage dates. The status service is not used: it gives cancelled and returned stock back,
 * and these orders never took stock.
 */
class OwnerPreviewCustomerSeeder extends Seeder
{
    public const CUSTOMER_EMAIL = 'customer1@example.com';

    /**
     * The newest order holds every catalog product, so the order page shows a long product
     * list beside its summary card, which stays in view while the list scrolls.
     */
    public const LONG_ORDER_LINES = [
        'Ceramic Vase' => 2, 'Ramadan Candle Set' => 1, 'Mosaic Mirror' => 1, 'Wooden Box' => 1,
        'Copper Tray' => 1, 'Damascus Lantern' => 1, 'Wall Hanging' => 1, 'Gift Basket' => 1,
    ];

    /**
     * Each order, oldest first so ids follow the dates: its lines (product name => count),
     * coupon, and the days ago it reached each stage.
     */
    public const ORDERS = [
        ['lines' => ['Wooden Box' => 2], 'coupon' => 'COAST5', 'stages' => ['new' => 35, 'processing' => 34, 'shipped' => 32, 'completed' => 30, 'returned' => 25]],
        ['lines' => ['Gift Basket' => 1], 'coupon' => null, 'stages' => ['new' => 21, 'cancelled' => 20]],
        ['lines' => ['Damascus Lantern' => 1, 'Copper Tray' => 2], 'coupon' => 'SPRING15', 'stages' => ['new' => 8, 'processing' => 7, 'shipped' => 5]],
        ['lines' => ['Wall Hanging' => 1], 'coupon' => null, 'stages' => ['new' => 4, 'processing' => 3]],
        ['lines' => self::LONG_ORDER_LINES, 'coupon' => null, 'stages' => ['new' => 1]],
    ];

    public const ADDRESSES = [
        ['country' => 'Syria', 'street' => 'Baron Street, Building 4', 'city' => 'Aleppo', 'zip_code' => '21000'],
        ['country' => 'Syria', 'street' => 'Al Hamra Street, Building 12', 'city' => 'Homs', 'zip_code' => '31000'],
    ];

    public const WISHLIST = ['Wall Hanging', 'Gift Basket', 'Damascus Lantern', 'Ceramic Vase'];

    public function run(CartPricingService $pricing, ShippingQuoteService $shippingQuotes): void
    {
        $customer = Customer::query()
            ->whereHas('user', fn ($query) => $query->where('email', self::CUSTOMER_EMAIL))
            ->with('user')
            ->firstOrFail();

        foreach (self::ADDRESSES as $address) {
            Address::query()->firstOrCreate(['customer_id' => $customer->id, 'street' => $address['street']], $address);
        }

        foreach (self::WISHLIST as $name) {
            $product = Product::query()->where('name', $name)->firstOrFail();
            WishList::query()->firstOrCreate(['customer_id' => $customer->id, 'products_id' => $product->id]);
        }

        $address = self::ADDRESSES[0];
        foreach (self::ORDERS as $order) {
            $this->placeOrder($customer, $order, $address, $pricing, $shippingQuotes);
        }
    }

    /** @param array{lines: array<string, int>, coupon: ?string, stages: array<string, int>} $order */
    private function placeOrder(Customer $customer, array $order, array $address, CartPricingService $pricing, ShippingQuoteService $shippingQuotes): void
    {
        $lines = collect($order['lines'])->map(function (int $count, string $name): array {
            $product = Product::query()->where('name', $name)->with('category')->firstOrFail();
            $unitPrice = round((float) ($product->new_price ?? $product->old_price ?? 0), 2);

            return ['product' => $product, 'count' => $count, 'unit_price' => $unitPrice, 'total' => round($unitPrice * $count, 2)];
        })->values();

        $subtotal = round($lines->sum('total'), 2);
        $coupon = $order['coupon'] ? Coupon::query()->where('code', $order['coupon'])->firstOrFail() : null;
        $placedAt = now()->subDays($order['stages']['new'])->setTime(11, 0);

        // The cart was opened shortly before checkout, so its own dates sit on the order's day.
        $cart = new Cart;
        $cart->forceFill(['created_at' => $placedAt->copy()->subHour(), 'updated_at' => $placedAt]);
        $cart->fill([
            'customer_id' => $customer->id,
            'status' => 'new',
            'payment_method' => 'cash_on_delivery',
            'secondary_phone' => $customer->user->phone,
            'coupon_name' => $coupon?->code,
            'placed_at' => $placedAt,
            'total_price_before_coupon' => $subtotal,
            'total_price_after_coupon' => $pricing->calculateDiscountedTotalFromCoupon($subtotal, $coupon),
        ]);
        $cart->timestamps = false;
        $cart->save();
        $cart->timestamps = true;
        $cart->forceFill(['order_number' => ApiPresenter::orderNumber($cart)])->save();

        foreach ($lines as $line) {
            $product = $line['product'];
            // The line keeps the branch that holds the product: staff read a line's store from this snapshot only (ADR 0043).
            $branch = $product->stockBalances()->whereHas('store', fn ($query) => $query->where('kind', 'physical'))->orderBy('store_id')->first()?->store;
            ProductCart::query()->create([
                'cart_id' => $cart->id,
                'product_id' => $product->id,
                'count' => $line['count'],
                'sum_price' => $line['total'],
                'product_snapshot' => [
                    'id' => (int) $product->id,
                    'product_id' => (int) $product->id,
                    'code' => (string) ($product->getAttribute('code') ?? $product->id),
                    'name' => $product->name,
                    'image' => $product->image,
                    'price' => $line['unit_price'],
                    'old_price' => $product->old_price,
                    'new_price' => $product->new_price,
                    'category' => $product->category ? ['id' => $product->category->id, 'name' => $product->category->name] : null,
                    'store' => $branch ? ['id' => $branch->id, 'name' => $branch->name] : null,
                    'store_id' => $branch?->id,
                    'category_id' => $product->category_id,
                ],
            ]);
        }

        $historical = isset($order['stages']['returned']);
        Shipping::query()->create($address + [
            'cart_id' => $cart->id,
            'recipient_name' => trim($customer->user->first_name.' '.$customer->user->last_name),
            'recipient_phone' => $customer->user->phone,
            'shipping_type' => 'standard',
            'wrapping_type' => $historical ? 'standard' : null,
            'shipping_fee' => $historical ? $shippingQuotes->fee('standard', $address['country'], $address['city']) : null,
            'agreed_shipping_price' => ! $historical && isset($order['stages']['shipped']) ? 12.50 : null,
        ]);

        // Each later stage is its own save, dated the day it was reached.
        foreach (array_slice($order['stages'], 1, null, true) as $stage => $daysAgo) {
            $cart->forceFill([
                'status' => $stage,
                Cart::STAGE_DATE_COLUMNS[$stage] => now()->subDays($daysAgo)->setTime(15, 0),
            ])->save();
        }
    }
}
