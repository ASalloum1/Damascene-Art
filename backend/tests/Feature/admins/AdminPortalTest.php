<?php

namespace Tests\Feature\admins;

use App\Models\Admin;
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

class AdminPortalTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_view_dashboard_and_create_users(): void
    {
        $adminUser = User::query()->create([
            'first_name' => 'Admin',
            'last_name' => 'User',
            'phone' => '0999000001',
            'email' => 'admin@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'admin',
            'status' => 'active',
        ]);

        Admin::query()->create([
            'user_id' => $adminUser->id,
        ]);

        $product = $this->createCatalog();
        [$customerUser, $customer] = $this->createCustomer();
        unset($customerUser);

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-20260505-0001',
            'payment_method' => 'credit_card',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 110,
            'placed_at' => now(),
        ]);

        ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 2,
            'sum_price' => 120,
            'product_id' => $product->id,
        ]);

        Sanctum::actingAs($adminUser);

        $dashboardResponse = $this->getJson('/api/admin/dashboard');

        $dashboardResponse
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Dashboard retrieved successfully.',
            ])
            ->assertJsonStructure([
                'message',
                'data' => [
                    'scope',
                    'as_of',
                    'business_date',
                    'tasks',
                    'metrics',
                    'sites',
                ],
            ])
            ->assertJsonPath('data.scope', 'admin');

        $createUserResponse = $this->postJson('/api/admin/users', [
            'first_name' => 'New',
            'last_name' => 'Customer',
            'email' => 'new-customer@example.com',
            'password' => 'password123',
            'password_confirmation' => 'password123',
            'phone' => '0999000005',
            'address' => 'Aleppo',
            'role' => 'customers',
            'status' => 'active',
        ]);

        $createUserResponse
            ->assertCreated()
            ->assertJsonFragment([
                'message' => 'User created successfully.',
                'role' => 'customers',
            ]);

        $this->assertDatabaseHas('users', [
            'email' => 'new-customer@example.com',
            'type' => 'customers',
            'status' => 'active',
        ]);
    }

    private function createCatalog(): Product
    {
        $managerUser = User::query()->create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => '0999000002',
            'email' => 'manager@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'store-manager',
            'status' => 'active',
        ]);

        $storeManager = StoreManager::query()->create([
            'user_id' => $managerUser->id,
            'status' => 'active',
        ]);

        $store = Store::query()->create([
            'store_manager_id' => $storeManager->id,
            'name' => 'Main Store',
            'status' => 'active',
        ]);

        $category = Category::query()->create([
            'store_id' => $store->id,
            'name' => 'Handmade Decor',
        ]);

        return Product::query()->create([
            'category_id' => $category->id,
            'name' => 'Mosaic Mirror',
            'old_price' => 120,
            'new_price' => 110,
            'amount' => 10,
            'status' => 'active',
        ]);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(): array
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

        $customer = Customer::query()->create([
            'user_id' => $user->id,
        ]);

        return [$user, $customer];
    }
}
