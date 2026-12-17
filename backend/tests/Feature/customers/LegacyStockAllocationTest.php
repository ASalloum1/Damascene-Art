<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\Category;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * A product with no balance rows sells from the legacy `products.amount`
 * through the online store, whatever its category (ADR 0043).
 */
class LegacyStockAllocationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_legacy_stock_is_allocated_to_the_online_store_and_cancelling_restores_the_amount(): void
    {
        [$customerUser] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Legacy Inlaid Box', amount: 5);
        // Even an old category link to a branch does not place the sale there.
        Category::query()->whereKey($product->category_id)->update(['store_id' => $branch->id]);
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();

        $this->signInPortal($customerUser);
        $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 2])->assertCreated();
        $quote = $this->getJson('/api/customers/cart-summary')->assertOk();
        $order = $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama', 'last_name' => 'Ali', 'phone' => '0999555555', 'country' => 'Syria',
            'street' => 'Bab Touma Street', 'city' => 'Damascus', 'zip_code' => '10011',
            'shipping_type' => 'standard', 'payment_method' => 'cash_on_delivery',
            'price_review_token' => $quote->json('data.price_review_token'),
        ])->assertCreated()->json('data.order');

        $allocation = OrderItemAllocation::query()->sole();
        $this->assertSame($onlineStore->id, (int) $allocation->store_id);
        $this->assertSame('legacy', $allocation->stock_type);
        $this->assertSame(3, (int) $product->fresh()->amount);
        $this->assertArrayNotHasKey('stores', $order);
        $this->assertNull($allocation->productCart->product_snapshot['store'] ?? null);
        $this->assertNull($allocation->productCart->product_snapshot['store_id'] ?? null);

        $this->signInPortal($this->createOnlineManager())
            ->postJson('/api/online-manager/orders/'.$order['id'].'/cancel')
            ->assertOk()
            ->assertJsonPath('data.order.status', 'cancelled');

        // The units go back to the legacy amount; no balance row turns the product location-managed.
        $this->assertSame(5, (int) $product->fresh()->amount);
        $this->assertSame(0, StoreStockBalance::query()->where('product_id', $product->id)->count());
    }

    public function test_cancelling_a_legacy_sale_placed_before_the_migration_restores_the_branch_row(): void
    {
        [, $customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        // The migration moved this product's legacy amount into its branch row.
        $product = $this->createProduct($branch, 'Migrated Copper Jug', amount: 3);
        $order = Cart::query()->create([
            'customer_id' => $customer->id, 'status' => 'new', 'order_number' => 'DA-OLD-1', 'payment_method' => 'cash_on_delivery',
            'placed_at' => now(), 'total_price_before_coupon' => 240, 'total_price_after_coupon' => 240,
        ]);
        $line = ProductCart::query()->create(['cart_id' => $order->id, 'product_id' => $product->id, 'count' => 2, 'sum_price' => 240]);
        OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id, 'store_id' => $branch->id, 'quantity' => 2,
            'stock_type' => 'legacy', 'fulfillment_status' => 'reserved',
        ]);

        $this->signInPortal($this->createOnlineManager())
            ->postJson('/api/online-manager/orders/'.$order->id.'/cancel')
            ->assertOk();

        $this->assertSame(5, (int) StoreStockBalance::query()->where('product_id', $product->id)->where('store_id', $branch->id)->value('quantity'));
        $this->assertSame(0, (int) $product->fresh()->amount);
    }

    public function test_cancelling_a_reserved_legacy_allocation_at_the_online_store_never_creates_a_balance_row(): void
    {
        [, $customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Reserved Legacy Ewer', amount: 1);
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $order = Cart::query()->create([
            'customer_id' => $customer->id, 'status' => 'new', 'order_number' => 'DA-LEGACY-RESERVED', 'payment_method' => 'cash_on_delivery',
            'placed_at' => now(), 'total_price_before_coupon' => 120, 'total_price_after_coupon' => 120,
        ]);
        $line = ProductCart::query()->create(['cart_id' => $order->id, 'product_id' => $product->id, 'count' => 1, 'sum_price' => 120]);
        $allocation = OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id, 'store_id' => $onlineStore->id, 'quantity' => 1,
            'stock_type' => 'legacy', 'fulfillment_status' => 'reserved',
        ]);

        $this->signInPortal($this->createOnlineManager())
            ->postJson('/api/online-manager/orders/'.$order->id.'/cancel')
            ->assertOk();

        $this->assertSame(2, (int) $product->fresh()->amount);
        $this->assertSame(0, StoreStockBalance::query()->where('product_id', $product->id)->count());
        $this->assertSame('cancelled_received', $allocation->fresh()->fulfillment_status);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'online@example.com',
            'password' => 'password123', 'type' => 'online-manager', 'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}
