<?php

namespace Tests\Concerns;

use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;

/**
 * Online orders shipped and then refused at the door through the online manager's API (#297).
 * Each order is one line of 2 units at $100 sourced from the online store's own stock.
 * The using class also uses CreatesPortalFixtures.
 */
trait CreatesShippedOnlineOrders
{
    protected function createRefusingOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'refusal-online@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }

    protected function shippedOnlineOrder(User $onlineManager, Product $product, ?string $customerEmail = null): Cart
    {
        $order = $this->receivedOnlineOrder($product, $customerEmail);
        $this->signInPortal($onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/ship', ['agreed_shipping_price' => 12.50])
            ->assertOk()
            ->assertJsonPath('data.order.status', 'shipped');

        return $order->fresh();
    }

    /** A shipped order the customer refused; the parcel goes back to the online store unless told otherwise. */
    protected function refusedOnlineOrder(User $onlineManager, Product $product, ?string $customerEmail = null, ?Store $destination = null): Cart
    {
        $order = $this->shippedOnlineOrder($onlineManager, $product, $customerEmail);
        $destination ??= Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->signInPortal($onlineManager)
            ->postJson('/api/online-manager/orders/'.$order->id.'/refuse', ['reason' => 'no_defect', 'destination_store_id' => $destination->id])
            ->assertOk()
            ->assertJsonPath('data.order.status', 'refused');

        return $order->fresh();
    }

    /** A product the online store holds 10 of, so several orders can take 2 each. */
    protected function onlineStockProduct(Store $branch, string $name): Product
    {
        $product = $this->createLegacyProduct($branch, $name, amount: 0);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => Store::query()->where('system_key', 'online-store')->value('id'),
            'quantity' => 10,
        ]);

        return $product;
    }

    private function receivedOnlineOrder(Product $product, ?string $customerEmail): Cart
    {
        $sequence = Cart::query()->count() + 1;
        $email = $customerEmail ?? 'refusal-customer'.$sequence.'@example.com';
        $customer = User::query()->where('email', $email)->first()?->customer;
        if (! $customer) {
            [, $customer] = $this->createCustomer($email);
        }
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'new',
            'order_number' => 'DA-301-'.$sequence,
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
        ]);
        Shipping::query()->create([
            'cart_id' => $order->id,
            'recipient_name' => 'Rama Ali',
            'recipient_phone' => '0999555555',
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'shipping_fee' => 38.5,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 200,
            'product_snapshot' => ['name' => $product->name, 'store' => ['id' => $onlineStore->id, 'name' => $onlineStore->name]],
        ]);
        OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id,
            'store_id' => $onlineStore->id,
            'quantity' => 2,
            'stock_type' => 'location',
            'fulfillment_status' => 'received',
        ]);

        return $order;
    }
}
