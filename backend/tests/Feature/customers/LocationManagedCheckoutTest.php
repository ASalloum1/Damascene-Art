<?php

namespace Tests\Feature\customers;

use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class LocationManagedCheckoutTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_checkout_fails_closed_for_products_with_location_managed_stock(): void
    {
        [$customerUser] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, amount: 6);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 3,
        ]);

        Sanctum::actingAs($customerUser);

        $added = $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 1,
        ])->assertCreated();
        $cartId = $added->json('data.cart.id');
        $quote = $this->getJson('/api/customers/cart-summary')->assertOk();

        $this->postJson('/api/customers/checkout', [
            'first_name' => 'Changed',
            'last_name' => 'Name',
            'phone' => '0999555555',
            'address' => 'Changed address',
            'street' => 'Changed street',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $quote->json('data.price_review_token'),
        ])
            ->assertStatus(409)
            ->assertJsonPath('message', 'Online checkout for location-managed stock is not available yet.');

        $this->assertDatabaseHas('carts', [
            'id' => $cartId,
            'status' => 'in-progres',
            'order_number' => null,
            'placed_at' => null,
            'total_price_before_coupon' => 120,
        ]);
        $this->assertDatabaseMissing('shippings', ['cart_id' => $cartId]);
        $this->assertSame('Rama', $customerUser->fresh()->first_name);
        $this->assertSame('Damascus', $customerUser->fresh()->address);
        $this->assertSame(6, (int) $product->fresh()->amount);
        $this->assertSame(3, (int) $balance->fresh()->quantity);
    }
}
