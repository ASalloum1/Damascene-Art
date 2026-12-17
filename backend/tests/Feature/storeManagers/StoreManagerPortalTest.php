<?php

namespace Tests\Feature\storeManagers;

use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\InStoreSale;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class StoreManagerPortalTest extends TestCase
{
    use RefreshDatabase;

    public function test_store_manager_only_sees_his_store_orders(): void
    {
        [$managerUser, $store] = $this->createStoreManagerWithStore('manager@example.com', 'Main Store');
        $scopedProduct = $this->createProduct($store, 'Mosaic Mirror');

        [, $otherStore] = $this->createStoreManagerWithStore('other-manager@example.com', 'Other Store');
        $otherProduct = $this->createProduct($otherStore, 'Copper Tray');

        $customer = $this->createCustomer();

        $visibleCart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'processing',
            'order_number' => 'ORD-20260505-0001',
            'payment_method' => 'credit_card',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
            'placed_at' => now(),
        ]);

        ProductCart::query()->create([
            'cart_id' => $visibleCart->id,
            'count' => 1,
            'sum_price' => 120,
            'product_id' => $scopedProduct->id,
            // A line's branch is the store its snapshot saved (ADR 0043).
            'product_snapshot' => ['store_id' => $store->id, 'store' => ['id' => $store->id, 'name' => $store->name]],
        ]);

        $hiddenCart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'processing',
            'order_number' => 'ORD-20260505-0002',
            'payment_method' => 'credit_card',
            'total_price_before_coupon' => 90,
            'total_price_after_coupon' => 90,
            'placed_at' => now(),
        ]);

        ProductCart::query()->create([
            'cart_id' => $hiddenCart->id,
            'count' => 1,
            'sum_price' => 90,
            'product_id' => $otherProduct->id,
            'product_snapshot' => ['store_id' => $otherStore->id, 'store' => ['id' => $otherStore->id, 'name' => $otherStore->name]],
        ]);

        $this->signInPortal($managerUser);

        $ordersResponse = $this->getJson('/api/store-manager/orders');

        $ordersResponse
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Orders retrieved successfully.',
                'order_number' => 'ORD-20260505-0001',
            ])
            ->assertJsonMissing([
                'order_number' => 'ORD-20260505-0002',
            ]);

        $dashboardResponse = $this->getJson('/api/store-manager/dashboard');

        $dashboardResponse
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Dashboard retrieved successfully.',
            ])
            ->assertJsonPath('data.scope', 'branch')
            ->assertJsonPath('data.tasks.0.count', 0)
            ->assertJsonMissing(['order_number' => 'ORD-20260505-0001'])
            ->assertJsonMissing(['order_number' => 'ORD-20260505-0002']);
    }

    public function test_dashboard_reports_confirmed_pos_sales_for_today(): void
    {
        config(['app.site_timezone' => 'Asia/Kolkata']);
        $this->travelTo(now()->setDate(2026, 12, 15)->setTime(19, 0));
        [$managerUser, $store] = $this->createStoreManagerWithStore('manager@example.com', 'Main Store');
        foreach ([
            '2026-12-15 18:29:59' => '15.00',
            '2026-12-15 18:30:00' => '40.00',
            '2026-12-15 19:00:00' => '120.00',
        ] as $confirmedAt => $amount) {
            InStoreSale::query()->create([
                'store_id' => $store->id,
                'confirmed_by_user_id' => $managerUser->id,
                'confirmation_key' => (string) Str::uuid(),
                'request_fingerprint' => hash('sha256', $confirmedAt),
                'subtotal' => $amount,
                'total' => $amount,
                'confirmed_at' => $confirmedAt,
            ]);
        }

        $this->signInPortal($managerUser);

        $dashboard = $this->getJson('/api/store-manager/dashboard')
            ->assertOk()
            ->assertJsonPath('data.metrics.0.key', 'today_pos_sales')
            ->assertJsonPath('data.metrics.0.amount', 160)
            ->json('data');

        $this->assertSame('2026-12-16', $dashboard['business_date']);
        $this->getJson('/api/store-manager/reports/financial?from=2026-12-15&to=2026-12-15')
            ->assertOk()->assertJsonPath('data.sales_by_channel.in_store.sales_amount', '15.00');
    }

    public function test_routes_no_dashboard_calls_are_gone(): void
    {
        // #243: nothing called these; the dashboard sells through pos/draft/* and reads
        // reports/financial, the treasury and the daily log instead.
        [$managerUser] = $this->createStoreManagerWithStore('manager@example.com', 'Main Store');
        $this->signInPortal($managerUser);

        $this->getJson('/api/store-manager/inventory')->assertNotFound();
        $this->getJson('/api/store-manager/reports')->assertNotFound();
        $this->postJson('/api/store-manager/pos/sales', [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => 1, 'quantity' => 1]],
        ])->assertNotFound();
        $this->assertDatabaseCount('in_store_sales', 0);
    }

    public function test_seeded_store_manager_receives_role_dashboard_contract(): void
    {
        Storage::fake('public');
        $this->seed();

        $managerUser = User::query()->where('email', 'manager1@example.com')->firstOrFail();
        $this->signInPortal($managerUser);

        $data = $this->getJson('/api/store-manager/dashboard')
            ->assertOk()
            ->json('data');

        $this->assertSame('branch', $data['scope']);
        $this->assertArrayHasKey('tasks', $data);
        $this->assertArrayHasKey('metrics', $data);
        $this->assertArrayHasKey('as_of', $data);
    }

    /**
     * @return array{0: User, 1: Store}
     */
    private function createStoreManagerWithStore(string $email, string $storeName): array
    {
        $user = User::query()->create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => '0999000002',
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'store-manager',
            'status' => 'active',
        ]);

        $storeManager = StoreManager::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);

        $store = Store::query()->create([
            'store_manager_id' => $storeManager->id,
            'name' => $storeName,
            'status' => 'active',
        ]);

        return [$user, $store];
    }

    private function createProduct(Store $store, string $name): Product
    {
        $category = Category::query()->create([
            'store_id' => $store->id,
            'name' => 'Handmade Decor',
        ]);

        return Product::query()->create([
            'category_id' => $category->id,
            'name' => $name,
            'old_price' => 120,
            'new_price' => 120,
            'amount' => 10,
            'status' => 'active',
        ]);
    }

    private function createCustomer(): Customer
    {
        $user = User::query()->create([
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999000003',
            'email' => 'customer@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        return Customer::query()->create([
            'user_id' => $user->id,
        ]);
    }
}
