<?php

namespace Tests\Feature\storeManagers;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Invalid input on store-manager endpoints must come back as 422 with an
 * errors object, not as the generic 500 of PortalController::respond().
 */
class StoreManagerValidationErrorsTest extends TestCase
{
    use RefreshDatabase;

    public function test_create_product_with_empty_name_and_negative_price_returns_422(): void
    {
        [$managerUser] = $this->createStoreManagerWithStore();

        Sanctum::actingAs($managerUser);

        $this->postJson('/api/store-manager/products', [
            'name' => '',
            'price' => -1,
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['name', 'price']);
    }

    public function test_update_order_status_with_invalid_status_returns_422(): void
    {
        [$managerUser] = $this->createStoreManagerWithStore();

        Sanctum::actingAs($managerUser);

        $cart = Cart::query()->create([
            'customer_id' => $this->createCustomer()->id,
            'status' => 'processing',
            'order_number' => 'ORD-20260505-0001',
            'payment_method' => 'credit_card',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
            'placed_at' => now(),
        ]);

        $this->postJson("/api/store-manager/orders/{$cart->id}/status", [
            'status' => ['cancelled'],
        ])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Validation failed.')
            ->assertJsonValidationErrors(['status']);

        $this->postJson("/api/store-manager/orders/{$cart->id}/status", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);
    }

    /**
     * @return array{0: User, 1: Store}
     */
    private function createStoreManagerWithStore(): array
    {
        $user = User::query()->create([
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
            'user_id' => $user->id,
            'status' => 'active',
        ]);

        $store = Store::query()->create([
            'store_manager_id' => $storeManager->id,
            'name' => 'Main Store',
            'status' => 'active',
        ]);

        return [$user, $store];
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
