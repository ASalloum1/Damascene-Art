<?php

namespace Database\Seeders;

use App\Models\Address;
use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Services\customers\ProductCartService;
use App\Services\customers\ShippingQuoteService;
use App\Support\ApiPresenter;
use Illuminate\Database\Seeder;
use RuntimeException;

/**
 * Country data for the owner's preview of #374 on the Admin E2E stack, which also serves the
 * storefront. It runs after OwnerPreviewAdminUsersStoresSeeder only when OWNER_PREVIEW_SEED=1
 * (frontend/Admin-panel/scripts/e2e-stack.js); E2E runs leave it out.
 *
 * ahmad.shami gets an address saved before #374 with the free text «Syria», which the address
 * rule no longer accepts and so is written directly (ADR 0050), and a coded one (`DE`). He also
 * gets a completed order to `DE`, so staff order details show the country's name, and an item in
 * his cart through the cart service, so checkout opens. The order's line was sold by the online
 * store, so no branch card's figures change.
 */
class OwnerPreviewCountriesSeeder extends Seeder
{
    public const CUSTOMER_EMAIL = 'ahmad.shami@example.com';

    public const ADDRESSES = [
        ['country' => 'Syria', 'street' => 'Shaalan Street, Building 7', 'city' => 'Damascus', 'zip_code' => '10012'],
        ['country' => 'DE', 'street' => 'Sonnenallee 112', 'city' => 'Berlin', 'zip_code' => '12045'],
    ];

    public function run(ProductCartService $carts, ShippingQuoteService $shippingQuotes): void
    {
        $customer = Customer::query()
            ->whereHas('user', fn ($query) => $query->where('email', self::CUSTOMER_EMAIL))
            ->with('user')
            ->firstOrFail();
        if ($customer->addresses()->exists()) {
            throw new RuntimeException('OwnerPreviewCountriesSeeder.run: the preview addresses already exist; start from a fresh database.');
        }

        foreach (self::ADDRESSES as $address) {
            Address::query()->create($address + ['customer_id' => $customer->id]);
        }
        $this->completedOrder($customer, 'Ceramic Vase', self::ADDRESSES[1], $shippingQuotes);
        $carts->store($customer, Product::query()->where('name', 'Damascus Lantern')->valueOrFail('id'));
    }

    /** @param  array<string, string>  $address */
    private function completedOrder(Customer $customer, string $productName, array $address, ShippingQuoteService $shippingQuotes): void
    {
        $product = Product::query()->where('name', $productName)->with('category')->firstOrFail();
        $store = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $price = round((float) ($product->new_price ?? $product->old_price ?? 0), 2);
        $placedAt = now()->subDays(6);

        $cart = new Cart;
        $cart->forceFill(['created_at' => $placedAt->copy()->subHour(), 'updated_at' => $placedAt]);
        $cart->fill([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'payment_method' => 'cash_on_delivery',
            'secondary_phone' => $customer->user->phone,
            'placed_at' => $placedAt,
            'total_price_before_coupon' => $price,
            'total_price_after_coupon' => $price,
            'processing_at' => $placedAt->copy()->addHour(),
            'shipped_at' => $placedAt->copy()->addDay(),
            'completed_at' => $placedAt->copy()->addDays(4),
        ]);
        $cart->timestamps = false;
        $cart->save();
        $cart->timestamps = true;
        $cart->forceFill(['order_number' => ApiPresenter::orderNumber($cart)])->save();

        // Staff read a line's seller from its snapshot only (ADR 0043).
        ProductCart::query()->create([
            'cart_id' => $cart->id,
            'product_id' => $product->id,
            'count' => 1,
            'sum_price' => $price,
            'product_snapshot' => [
                'id' => (int) $product->id,
                'product_id' => (int) $product->id,
                'code' => (string) ($product->getAttribute('code') ?? $product->id),
                'name' => $product->name,
                'image' => $product->image,
                'price' => $price,
                'old_price' => $product->old_price,
                'new_price' => $product->new_price,
                'category' => $product->category ? ['id' => $product->category->id, 'name' => $product->category->name] : null,
                'store' => ['id' => $store->id, 'name' => $store->name],
                'store_id' => $store->id,
                'category_id' => $product->category_id,
            ],
        ]);

        Shipping::query()->create($address + [
            'cart_id' => $cart->id,
            'recipient_name' => trim($customer->user->first_name.' '.$customer->user->last_name),
            'recipient_phone' => $customer->user->phone,
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'shipping_fee' => $shippingQuotes->fee('standard', $address['country'], $address['city']),
        ]);
    }
}
