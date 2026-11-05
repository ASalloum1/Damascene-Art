<?php

namespace Tests\Feature\storeManagers;

use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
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
        ]);

        Sanctum::actingAs($managerUser);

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
            ->assertJsonPath('data.summary.new_orders_today', 1);
    }

    public function test_dashboard_sales_include_today_order_without_placed_at(): void
    {
        [$managerUser, $store] = $this->createStoreManagerWithStore('manager@example.com', 'Main Store');
        $product = $this->createProduct($store, 'Mosaic Mirror');
        $customer = $this->createCustomer();

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
        ]);

        ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 120,
            'product_id' => $product->id,
        ]);

        $this->assertNull($cart->fresh()->placed_at);

        Sanctum::actingAs($managerUser);

        $sales = $this->getJson('/api/store-manager/dashboard')
            ->assertOk()
            ->json('data.sales_last_7_days');

        $this->assertCount(7, $sales);
        $this->assertSame(now()->toDateString(), $sales[6]['date']);
        $this->assertEquals(120, $sales[6]['total']);
    }

    public function test_seeded_orders_appear_in_dashboard_sales_last_7_days(): void
    {
        $this->seed();

        $managerUser = User::query()->where('email', 'manager1@example.com')->firstOrFail();
        Sanctum::actingAs($managerUser);

        $data = $this->getJson('/api/store-manager/dashboard')
            ->assertOk()
            ->json('data');

        $this->assertGreaterThan(0, $data['summary']['total_sales']);
        $this->assertEquals(
            $data['summary']['total_sales'],
            collect($data['sales_last_7_days'])->sum('total'),
        );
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
