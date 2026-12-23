<?php

namespace Tests\Feature\storeManagers;

use App\Models\Cart;
use App\Models\Category;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\RateFeedbackProduct;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Services\backoffice\BackofficeService;
use App\Services\shared\NotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * A location's products are the ones with a balance row there, even at 0
 * (ADR 0043). The category never places a product in a branch.
 */
class BranchProductsFromStockTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const TAB = '5b0c7b52-1b8f-4a39-9a54-2f3a8c1d9e10';

    public function test_pos_finds_drafts_and_sells_an_uncategorized_product_held_in_the_branch(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->stockedProduct($store, 'Loose Brass Bell', null, 3);

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/pos/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.id', $product->id)
            ->assertJsonPath('data.products.0.category', null);
        $this->getJson('/api/store-manager/pos/products?search=Brass')
            ->assertOk()
            ->assertJsonCount(1, 'data.products')
            ->assertJsonPath('data.products.0.available_quantity', 3);

        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => self::TAB])->assertOk();
        $this->putJson('/api/store-manager/pos/draft/line', [
            'tab_id' => self::TAB, 'revision' => 0, 'product_id' => $product->id, 'quantity' => 2,
        ])->assertOk()->assertJsonPath('lines.0.product_id', $product->id);
        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => self::TAB])
            ->assertOk()
            ->assertJsonPath('products.0.id', $product->id);
        $this->postJson('/api/store-manager/pos/draft/review', ['tab_id' => self::TAB, 'revision' => 1])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/sale', [
            'tab_id' => self::TAB, 'revision' => 1, 'confirmation_key' => (string) Str::uuid(), 'prices' => [],
        ])->assertCreated();

        $this->assertSame(1, (int) StoreStockBalance::query()->where('store_id', $store->id)->where('product_id', $product->id)->value('quantity'));
    }

    public function test_pos_products_carry_the_english_category_name(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $typed = Category::query()->create(['name' => 'نحاسيات', 'name_en' => 'Copperware']);
        $translated = Category::query()->create(['name' => 'خشبيات', 'name_en' => null]);
        $translated->forceFill(['name_en_auto' => 'Woodwork', 'name_en_auto_source' => 'خشبيات'])->saveQuietly();
        $arabicOnly = Category::query()->create(['name' => 'فخار', 'name_en' => null]);
        $this->stockedProduct($store, 'A copper tray', $typed, 1);
        $this->stockedProduct($store, 'B wooden box', $translated, 1);
        $this->stockedProduct($store, 'C clay jar', $arabicOnly, 1);
        $this->stockedProduct($store, 'D loose bell', null, 1);

        $this->signInPortal($manager);

        $products = $this->getJson('/api/store-manager/pos/products')->assertOk()->json('data.products');

        $this->assertSame(
            [['نحاسيات', 'Copperware'], ['خشبيات', 'Woodwork'], ['فخار', null], [null, null]],
            array_map(fn (array $product): array => [$product['category'], $product['category_english_name']], $products),
        );
    }

    public function test_pos_sale_can_exceed_both_online_order_limits(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $quantity = config('cart.max_quantity_per_order') + 1;
        $product = $this->stockedProduct($store, 'Brass Bell', null, $quantity);
        $product->update(['max_quantity_per_order' => 1]);
        $this->signInPortal($manager);

        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => self::TAB])->assertOk();
        $this->putJson('/api/store-manager/pos/draft/line', [
            'tab_id' => self::TAB, 'revision' => 0, 'product_id' => $product->id, 'quantity' => $quantity,
        ])->assertOk()->assertJsonPath('lines.0.quantity', $quantity);
        $this->postJson('/api/store-manager/pos/draft/review', ['tab_id' => self::TAB, 'revision' => 1])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/sale', [
            'tab_id' => self::TAB, 'revision' => 1, 'confirmation_key' => (string) Str::uuid(), 'prices' => [],
        ])->assertCreated()->assertJsonPath('sale.items.0.quantity', $quantity);

        $this->assertDatabaseHas('store_stock_balances', [
            'store_id' => $store->id, 'product_id' => $product->id, 'quantity' => 0,
        ]);
    }

    public function test_pos_sells_a_product_of_an_inactive_category_and_ignores_the_category_branch(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $paused = Category::query()->create(['name' => 'أقمشة موقوفة', 'is_active' => false]);
        $sold = $this->stockedProduct($store, 'Paused Silk Scarf', $paused, 2);
        // A product with no stock row here is not in the branch, whatever its category.
        $linkedOnly = Category::query()->create(['name' => 'Old Branch Category']);
        $notHere = Product::query()->create([
            'category_id' => $linkedOnly->id, 'name' => 'Paused Linked Tray', 'old_price' => 10, 'amount' => 4, 'status' => 'active',
        ]);

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/pos/products?search=Paused')
            ->assertOk()
            ->assertJsonCount(1, 'data.products')
            ->assertJsonPath('data.products.0.id', $sold->id)
            ->assertJsonPath('data.products.0.category', 'أقمشة موقوفة');

        $this->postJson('/api/store-manager/pos/draft/lease', ['tab_id' => self::TAB])->assertOk();
        $this->putJson('/api/store-manager/pos/draft/line', [
            'tab_id' => self::TAB, 'revision' => 0, 'product_id' => $notHere->id, 'quantity' => 1,
        ])->assertNotFound();
        $this->putJson('/api/store-manager/pos/draft/line', [
            'tab_id' => self::TAB, 'revision' => 0, 'product_id' => $sold->id, 'quantity' => 2,
        ])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/review', ['tab_id' => self::TAB, 'revision' => 1])->assertOk();
        $this->postJson('/api/store-manager/pos/draft/sale', [
            'tab_id' => self::TAB, 'revision' => 1, 'confirmation_key' => (string) Str::uuid(), 'prices' => [],
        ])->assertCreated();

        $this->assertSame(0, (int) StoreStockBalance::query()->where('product_id', $sold->id)->value('quantity'));
    }

    public function test_admin_store_filter_and_product_count_come_from_stock_including_zero_rows(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        [, , $other] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        $linkedCategory = Category::query()->create(['name' => 'Old Branch Category']);
        $empty = $this->stockedProduct($store, 'Empty Shelf Lamp', null, 0);
        $held = $this->stockedProduct($store, 'Held Copper Jug', $linkedCategory, 2);
        $elsewhere = $this->stockedProduct($other, 'Elsewhere Vase', $linkedCategory, 5);

        $this->signInPortal($this->createAdmin());

        $ids = collect($this->getJson('/api/admin/products?store_id='.$store->id)->assertOk()->json('data.products'))->pluck('id')->sort()->values()->all();
        $this->assertSame([$empty->id, $held->id], $ids);
        $this->assertNotContains($elsewhere->id, $ids);

        $this->getJson('/api/admin/stores/'.$store->id)->assertOk()->assertJsonPath('data.store.products_count', 2);
        $this->getJson('/api/admin/stores/'.$other->id)->assertOk()->assertJsonPath('data.store.products_count', 1);
    }

    public function test_branch_product_reviews_are_those_of_products_in_its_stock(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        [, , $other] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        [, $customer] = $this->createCustomer();
        $linkedCategory = Category::query()->create(['name' => 'Old Branch Category']);
        $here = $this->stockedProduct($store, 'Zero Stock Lantern', null, 0);
        $there = $this->stockedProduct($other, 'Linked Elsewhere Dish', $linkedCategory, 1);
        $hereReview = RateFeedbackProduct::query()->create(['customer_id' => $customer->id, 'product_id' => $here->id, 'feedback' => 'Lovely.', 'rate' => 5, 'status' => 'pending']);
        $thereReview = RateFeedbackProduct::query()->create(['customer_id' => $customer->id, 'product_id' => $there->id, 'feedback' => 'Fine.', 'rate' => 4, 'status' => 'pending']);
        $service = app(BackofficeService::class);

        $this->assertSame([$hereReview->id], collect($service->reviews([], $store))->pluck('id')->all());

        $service->updateReviewStatus('product', $hereReview->id, ['status' => 'approved'], $store);
        try {
            $service->updateReviewStatus('product', $thereReview->id, ['status' => 'approved'], $store);
            $this->fail('A review of a product outside the branch stock was changed.');
        } catch (HttpException $exception) {
            $this->assertSame(404, $exception->getStatusCode());
        }
    }

    public function test_staff_order_and_transaction_stores_come_from_the_line_snapshot_only(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        [, $customer] = $this->createCustomer();
        $linkedCategory = Category::query()->create(['name' => 'Old Branch Category']);
        $product = $this->stockedProduct($store, 'Snapshot Tray', $linkedCategory, 4);
        $withoutStore = $this->legacyOrder($customer->id, 'ORD-NO-STORE', $product, []);
        $withStore = $this->legacyOrder($customer->id, 'ORD-SNAPSHOT-STORE', $product, ['store' => ['id' => $store->id, 'name' => $store->name], 'store_id' => $store->id]);

        $this->signInPortal($manager);
        $this->assertSame(['ORD-SNAPSHOT-STORE'], collect($this->getJson('/api/store-manager/orders')->assertOk()->json('data.orders'))->pluck('order_number')->all());

        $this->signInPortal($this->createAdmin());
        $orders = collect($this->getJson('/api/admin/orders')->assertOk()->json('data.orders'))->keyBy('order_number');
        $this->assertNull($orders['ORD-NO-STORE']['store']);
        $this->assertSame([], $orders['ORD-NO-STORE']['stores']);
        $this->assertNull($orders['ORD-NO-STORE']['items'][0]['store']);
        $this->assertSame('Main Store', $orders['ORD-SNAPSHOT-STORE']['store']);

        $transactions = collect($this->getJson('/api/admin/financials')->assertOk()->json('data.transactions'))->keyBy('order_id');
        $this->assertNull($transactions[$withoutStore->id]['store']);
        $this->assertSame('Main Store', $transactions[$withStore->id]['store']);
    }

    /** @param  array<string, mixed>  $snapshotStore */
    public function test_low_stock_alerts_reach_every_low_branch_holding_the_product_and_no_category_branch(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        [, , $other] = $this->createStoreManagerWithStore('other@example.com', 'Other Branch');
        [, , $categoryBranch] = $this->createStoreManagerWithStore('category@example.com', 'Category Branch');
        $linkedCategory = Category::query()->create(['name' => 'Old Branch Category']);
        $product = $this->stockedProduct($store, 'Low Brass Lamp', $linkedCategory, 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $other->id, 'quantity' => 2]);

        app(NotificationService::class)->notifyLowStock($product);

        $alerted = SystemNotification::query()->where('audience', 'store-manager')->where('type', 'alert')->pluck('store_id')->map(fn ($id): int => (int) $id)->sort()->values()->all();
        $this->assertSame([$store->id, $other->id], $alerted);
        $this->assertDatabaseHas('system_notifications', ['audience' => 'admin', 'type' => 'alert']);
    }

    public function test_first_branch_notifications_list_low_stock_products_held_in_the_branch(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        [, , $categoryBranch] = $this->createStoreManagerWithStore('category@example.com', 'Category Branch');
        $linkedCategory = Category::query()->create(['name' => 'Old Branch Category']);
        $this->stockedProduct($store, 'Held Low Bowl', null, 1);
        $this->stockedProduct($categoryBranch, 'Linked Low Plate', $linkedCategory, 1);

        $this->signInPortal($manager);
        $descriptions = collect($this->getJson('/api/store-manager/notifications')->assertOk()->json('data.notifications'))
            ->where('type', 'alert')->pluck('description')->implode(' ');

        $this->assertStringContainsString('Held Low Bowl', $descriptions);
        $this->assertStringNotContainsString('Linked Low Plate', $descriptions);
    }

    private function legacyOrder(int $customerId, string $number, Product $product, array $snapshotStore): Cart
    {
        $order = Cart::query()->create([
            'customer_id' => $customerId, 'status' => 'new', 'order_number' => $number, 'payment_method' => 'cash_on_delivery',
            'placed_at' => now(), 'total_price_before_coupon' => 35, 'total_price_after_coupon' => 35,
        ]);
        ProductCart::query()->create([
            'cart_id' => $order->id, 'product_id' => $product->id, 'count' => 1, 'sum_price' => 35,
            'product_snapshot' => ['product_id' => $product->id, 'name' => $product->name, 'price' => 35, ...$snapshotStore],
        ]);

        return $order;
    }

    private function stockedProduct(Store $store, string $name, ?Category $category, int $quantity): Product
    {
        $product = Product::query()->create([
            'category_id' => $category?->id,
            'name' => $name,
            'old_price' => 40,
            'new_price' => 35,
            'amount' => 0,
            'status' => 'active',
        ]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'quantity' => $quantity]);

        return $product;
    }
}
