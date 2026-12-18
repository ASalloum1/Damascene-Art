<?php

namespace Tests\Feature\System;

use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Services\shared\NotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * Low stock reads where the product's stock lives (ADR 0043): its balance rows when it has
 * any, else the legacy products.amount. A branch hears of its own available quantity; the
 * admin hears of the product's total available quantity across all locations.
 */
class LowStockAlertsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_a_product_with_no_stock_rows_keeps_the_legacy_amount_rule(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $low = $this->createLegacyProduct($branch, 'Legacy Low Tray', amount: 3);
        $stocked = $this->createLegacyProduct($branch, 'Legacy Full Tray', amount: 9);

        app(NotificationService::class)->notifyLowStock($low);
        app(NotificationService::class)->notifyLowStock($stocked);

        $this->assertSame(['admin' => 'المنتج "Legacy Low Tray" انخفض مخزونه إلى 3 قطعة.'], $this->alerts());
    }

    public function test_only_the_branch_whose_own_stock_is_low_hears_of_it(): void
    {
        [, , $low] = $this->createStoreManagerWithStore('low@example.com', 'Low Branch');
        [, , $full] = $this->createStoreManagerWithStore('full@example.com', 'Full Branch');
        $product = $this->createProduct($low, 'Brass Lantern', amount: 3);
        $this->stock($product, $full, 20);

        app(NotificationService::class)->notifyLowStock($product);

        // 23 in all: the admin is not alerted.
        $this->assertSame(['store:'.$low->id => 'المنتج "Brass Lantern" انخفض مخزونه إلى 3 قطعة.'], $this->alerts());
    }

    public function test_the_admin_hears_when_the_total_across_all_locations_is_low(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Inlaid Box', amount: 2);
        $this->stock($product, $this->systemStore('central-warehouse'), 3);

        app(NotificationService::class)->notifyLowStock($product);

        $this->assertSame([
            'admin' => 'المنتج "Inlaid Box" انخفض مخزونه إلى 5 قطعة.',
            'store:'.$branch->id => 'المنتج "Inlaid Box" انخفض مخزونه إلى 2 قطعة.',
        ], $this->alerts());
    }

    public function test_reserved_stock_is_not_available(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Mosaic Mirror', amount: 10);
        StoreStockBalance::query()->where('product_id', $product->id)->update(['reserved_quantity' => 6]);

        app(NotificationService::class)->notifyLowStock($product);

        $this->assertSame([
            'admin' => 'المنتج "Mosaic Mirror" انخفض مخزونه إلى 4 قطعة.',
            'store:'.$branch->id => 'المنتج "Mosaic Mirror" انخفض مخزونه إلى 4 قطعة.',
        ], $this->alerts());
    }

    public function test_editing_a_well_stocked_product_whose_legacy_amount_is_zero_alerts_nobody(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Copper Jug', amount: 20);
        $this->assertSame(0, (int) $product->amount);

        $this->signInPortal($this->createAdmin());
        $this->putJson('/api/admin/products/'.$product->id, [
            'name' => 'Copper Jug',
            'category_id' => $product->category_id,
        ])->assertOk();

        $this->assertSame([], $this->alerts());
    }

    public function test_admin_first_visit_lists_only_products_that_are_really_low(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $this->createProduct($branch, 'Low Older Vase', amount: 2);
        $this->createLegacyProduct($branch, 'Legacy Low Vase', amount: 3);
        $reserved = $this->createProduct($branch, 'Reserved Vase', amount: 10);
        StoreStockBalance::query()->where('product_id', $reserved->id)->update(['reserved_quantity' => 6]);
        $this->createLegacyProduct($branch, 'Legacy Full Vase', amount: 9);
        foreach (range(1, 6) as $index) {
            $this->createProduct($branch, 'Stocked Vase '.$index, amount: 20);
        }

        $this->signInPortal($this->createAdmin());
        $alerts = collect($this->getJson('/api/admin/notifications')->assertOk()->json('data.notifications'))
            ->where('type', 'alert')->pluck('description')->sort()->values()->all();

        $this->assertSame([
            'المنتج "Legacy Low Vase" انخفض مخزونه إلى 3 قطعة.',
            'المنتج "Low Older Vase" انخفض مخزونه إلى 2 قطعة.',
            'المنتج "Reserved Vase" انخفض مخزونه إلى 4 قطعة.',
        ], $alerts);
    }

    public function test_branch_first_visit_lists_only_its_own_low_rows(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        [, , $other] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        $this->createProduct($branch, 'Low Here Plate', amount: 3);
        $reserved = $this->createProduct($branch, 'Reserved Plate', amount: 10);
        StoreStockBalance::query()->where('product_id', $reserved->id)->update(['reserved_quantity' => 6]);
        foreach (range(1, 6) as $index) {
            $this->createProduct($branch, 'Stocked Plate '.$index, amount: 20);
        }
        $lowElsewhere = $this->createProduct($other, 'Low Elsewhere Plate', amount: 1);
        $this->stock($lowElsewhere, $branch, 20);

        $this->signInPortal($manager);
        $alerts = collect($this->getJson('/api/store-manager/notifications')->assertOk()->json('data.notifications'))
            ->where('type', 'alert')->pluck('description')->sort()->values()->all();

        $this->assertSame([
            'المنتج "Low Here Plate" انخفض مخزونه إلى 3 قطعة.',
            'المنتج "Reserved Plate" انخفض مخزونه إلى 4 قطعة.',
        ], $alerts);
    }

    public function test_checkout_from_branch_stock_alerts_the_branch_it_drops_to_five(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $dropping = $this->createProduct($branch, 'Dropping Lamp', amount: 7);
        $stocked = $this->createProduct($branch, 'Stocked Lamp', amount: 20);
        [$customer] = $this->createCustomer();

        $this->signInPortal($customer);
        $this->postJson('/api/customers/product-carts', ['product_id' => $dropping->id, 'count' => 2])->assertCreated();
        $this->postJson('/api/customers/product-carts', ['product_id' => $stocked->id, 'count' => 2])->assertCreated();
        $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'phone' => '0999555555',
            'shipping_type' => 'express',
            'wrapping_type' => 'wooden_box',
            'payment_method' => 'cash_on_delivery',
        ])->assertCreated();

        $this->assertSame([
            'admin' => 'المنتج "Dropping Lamp" انخفض مخزونه إلى 5 قطعة.',
            'store:'.$branch->id => 'المنتج "Dropping Lamp" انخفض مخزونه إلى 5 قطعة.',
        ], $this->alerts());
    }

    /** @return array<string, string> low-stock alerts keyed by recipient */
    private function alerts(): array
    {
        return SystemNotification::query()
            ->where('type', 'alert')
            ->orderBy('audience')
            ->orderBy('store_id')
            ->get()
            ->mapWithKeys(fn (SystemNotification $alert): array => [
                ($alert->audience === 'admin' ? 'admin' : 'store:'.$alert->store_id) => $alert->description,
            ])
            ->all();
    }

    private function stock(Product $product, Store $store, int $quantity): void
    {
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'quantity' => $quantity]);
    }

    private function systemStore(string $key): Store
    {
        return Store::query()->where('system_key', $key)->firstOrFail();
    }
}
