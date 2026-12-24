<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\SystemNotification;
use App\Services\shared\NotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #243: order and low-stock notifications link to a page the staff apps route, with the
 * record in the query (`frontend/shared/staffRouter.mjs` reads these exact forms).
 */
class StaffNotificationLinksTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_an_allocated_order_links_admin_to_the_order_and_the_source_branch_to_its_task(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore('source@example.com', 'Source Branch');
        $product = $this->createProduct($branch, 'Brass Lantern');
        $order = $this->createOrder();
        $allocation = $this->addLine($order, $product, $branch, allocated: true);

        app(NotificationService::class)->notifyNewOrder($order);

        $this->assertStringContainsString('بقيمة $120.', SystemNotification::query()->where('audience', 'admin')->sole()->description);
        $this->assertSame('/admin/orders?tab=all-orders&order='.$order->id, $this->linkFor('admin', null, 'order'));
        $this->assertSame('/store/fulfillment-tasks?allocation='.$allocation->id, $this->linkFor('store-manager', $branch->id, 'order'));
    }

    /** 16.15: a branch hears of a customer order only when a fulfillment task is assigned to it. */
    public function test_an_order_with_no_task_for_the_branch_sends_the_branch_no_notification(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore('legacy@example.com', 'Legacy Branch');
        $product = $this->createProduct($branch, 'Inlaid Box');
        $order = $this->createOrder();
        $this->addLine($order, $product, $branch, allocated: false);

        app(NotificationService::class)->notifyNewOrder($order);

        $this->assertStringContainsString('بقيمة $120.', SystemNotification::query()->where('audience', 'admin')->sole()->description);
        $this->assertSame('/admin/orders?tab=all-orders&order='.$order->id, $this->linkFor('admin', null, 'order'));
        $this->assertSame(0, SystemNotification::query()->where('audience', 'store-manager')->count());
    }

    public function test_low_stock_links_admin_to_the_warehouse_tab_and_the_branch_to_its_inventory(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore('stock@example.com', 'Stock Branch');
        $product = $this->createProduct($branch, 'Mosaic Tray', amount: 2);

        app(NotificationService::class)->notifyLowStock($product);

        $this->assertSame('/admin/products?tab=warehouse&product='.$product->id, $this->linkFor('admin', null, 'alert'));
        $this->assertSame('/store/products?tab=inventory&product='.$product->id, $this->linkFor('store-manager', $branch->id, 'alert'));
    }

    private function linkFor(string $audience, ?int $storeId, string $type): ?string
    {
        return SystemNotification::query()
            ->where('audience', $audience)
            ->where('store_id', $storeId)
            ->where('type', $type)
            ->sole()
            ->link;
    }

    private function createOrder(): Cart
    {
        [, $customer] = $this->createCustomer('links@example.com');

        return Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'new',
            'order_number' => 'DA-2043',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
        ]);
    }

    private function addLine(Cart $order, $product, Store $source, bool $allocated): ?OrderItemAllocation
    {
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 1,
            'sum_price' => 120,
            'product_snapshot' => ['name' => $product->name, 'store' => ['id' => $source->id, 'name' => $source->name]],
        ]);

        return $allocated
            ? OrderItemAllocation::query()->create([
                'product_cart_id' => $line->id,
                'store_id' => $source->id,
                'quantity' => 1,
                'stock_type' => 'location',
                'fulfillment_status' => 'reserved',
            ])
            : null;
    }
}
