<?php

namespace Tests\Concerns;

use App\Models\Cart;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Testing\TestResponse;

/**
 * One line of an online order that a branch or the warehouse prepares, and the three people who move it: the branch, the
 * online store and the admin (ADR 0064). The using class also uses CreatesPortalFixtures.
 */
trait HandsOverOrderPieces
{
    protected User $admin;

    protected User $branchManager;

    protected User $onlineManager;

    protected Store $branch;

    protected Store $warehouse;

    protected Store $online;

    protected Product $product;

    protected Cart $order;

    /** The order has taken its pieces out of the stock already; `$left` more stand at the same place. */
    protected function orderOf(int $quantity, int $left = 4, bool $fromWarehouse = false): OrderItemAllocation
    {
        $this->admin = $this->createAdmin();
        [$this->branchManager, , $this->branch] = $this->createStoreManagerWithStore('branch@example.com', 'الحميدية');
        $this->warehouse = Store::query()->where('system_key', 'central-warehouse')->sole();
        $this->online = Store::query()->where('system_key', 'online-store')->sole();
        $this->onlineManager = User::factory()->create(['type' => 'online-manager', 'status' => 'active', 'password' => 'password123']);
        $this->online->update(['store_manager_id' => StoreManager::query()->create(['user_id' => $this->onlineManager->id, 'status' => 'active'])->id]);
        $this->product = $this->createProduct($this->branch, 'صندوق صدف', amount: $left);
        $source = $this->branch;
        if ($fromWarehouse) {
            $source = $this->warehouse;
            StoreStockBalance::query()->create(['product_id' => $this->product->id, 'store_id' => $source->id, 'quantity' => $left]);
            OnlineWarehouseAllowance::query()->create(['product_id' => $this->product->id, 'granted_quantity' => $quantity + $left, 'consumed_quantity' => $quantity]);
        }
        $this->order = Cart::query()->create([
            'customer_id' => $this->createCustomer()[1]->id, 'status' => 'new', 'order_number' => 'DA-1042', 'payment_method' => 'cash_on_delivery',
            'placed_at' => now(), 'total_price_before_coupon' => $quantity * 120, 'total_price_after_coupon' => $quantity * 120,
        ]);
        Shipping::query()->create(['cart_id' => $this->order->id, 'recipient_name' => 'Rama Ali', 'country' => 'SY', 'city' => 'Damascus', 'shipping_type' => 'standard', 'wrapping_type' => 'standard']);
        $line = ProductCart::query()->create([
            'cart_id' => $this->order->id, 'product_id' => $this->product->id, 'count' => $quantity, 'sum_price' => $quantity * 120,
            'product_snapshot' => ['name' => $this->product->name],
        ]);

        return OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id, 'store_id' => $source->id, 'quantity' => $quantity, 'stock_type' => 'location', 'fulfillment_status' => 'reserved',
        ]);
    }

    /** @param array<string, mixed> $body */
    protected function branchDoes(string $action, OrderItemAllocation $piece, array $body = []): TestResponse
    {
        return $this->signInPortal($this->branchManager)->postJson("/api/store-manager/order-fulfillment-tasks/{$piece->id}/{$action}", $body);
    }

    /** @param array<string, mixed> $body */
    protected function warehouseDoes(string $action, OrderItemAllocation $piece, array $body = []): TestResponse
    {
        return $this->signInPortal($this->admin)->postJson("/api/admin/order-fulfillment-tasks/{$piece->id}/{$action}", $body);
    }

    /** @param array<string, mixed> $body */
    protected function onlineDoes(string $action, OrderItemAllocation $piece, array $body = []): TestResponse
    {
        return $this->signInPortal($this->onlineManager)->postJson("/api/online-manager/orders/{$this->order->id}/allocations/{$piece->id}/{$action}", $body);
    }

    /** @return array{int, int} what the place has of the product, and how much of it is held */
    protected function stockAt(Store $store): array
    {
        $balance = StoreStockBalance::query()->where('product_id', $this->product->id)->where('store_id', $store->id)->first();

        return [(int) $balance?->quantity, (int) $balance?->reserved_quantity];
    }

    /** @return array<string, mixed> the order as the online manager opens it */
    protected function openedOrder(): array
    {
        return $this->signInPortal($this->onlineManager)->getJson('/api/online-manager/orders/'.$this->order->id)->assertOk()->json('data.order');
    }

    /** @return list<array{string, int}> each row of the line, its state and how many pieces, in order */
    protected function rows(): array
    {
        return OrderItemAllocation::query()->orderBy('id')->get()
            ->map(fn (OrderItemAllocation $row): array => [$row->fulfillment_status, $row->quantity])->all();
    }
}
