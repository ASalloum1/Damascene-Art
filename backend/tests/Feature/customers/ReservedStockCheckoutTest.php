<?php

namespace Tests\Feature\customers;

use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ReservedStockCheckoutTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_checkout_uses_only_unreserved_source_stock_and_preserves_the_hold(): void
    {
        [$customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore('held-stock@example.com', 'Held Stock Branch');
        $product = $this->createLegacyProduct($branch, 'Held Stock Bowl', amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 5,
            'reserved_quantity' => 2,
        ]);
        OnlineSourcePreference::query()->create(['store_id' => $branch->id, 'enabled' => true]);
        OnlineProductSourcePreference::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'visible' => true,
        ]);

        $this->signInPortal($customer);
        $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 3,
        ])->assertCreated();
        $summary = $this->getJson('/api/customers/cart-summary')->assertOk();

        $order = $this->postJson('/api/customers/checkout', $this->checkoutPayload($summary->json('data.price_review_token')))
            ->assertCreated()
            ->json('data.order');

        $this->assertArrayNotHasKey('amount', $order['product_carts'][0]['product']);
        $this->assertSame([
            ['store_id' => $branch->id, 'source_name' => $branch->name, 'quantity' => 3, 'stock_type' => 'location'],
        ], $order['product_carts'][0]['allocations']);
        $this->assertSame(2, (int) $balance->fresh()->quantity);
        $this->assertSame(2, (int) $balance->fresh()->reserved_quantity);
        $this->assertSame(0, $balance->fresh()->availableQuantity());
    }

    public function test_checkout_shortage_totals_exclude_reserved_units_and_leave_them_untouched(): void
    {
        [$customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore('held-shortage@example.com', 'Held Shortage Branch');
        $product = $this->createLegacyProduct($branch, 'Held Shortage Bowl', amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 5,
            'reserved_quantity' => 1,
        ]);
        OnlineSourcePreference::query()->create(['store_id' => $branch->id, 'enabled' => true]);
        OnlineProductSourcePreference::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'visible' => true,
        ]);

        $this->signInPortal($customer);
        $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 4,
        ])->assertCreated();
        $summary = $this->getJson('/api/customers/cart-summary')->assertOk();
        $balance->update(['reserved_quantity' => 2]);

        $this->postJson('/api/customers/checkout', $this->checkoutPayload($summary->json('data.price_review_token')))
            ->assertStatus(409)
            ->assertJsonPath('data.unavailable_items.0.product_id', $product->id)
            ->assertJsonMissingPath('data.unavailable_items.0.requested_quantity')
            ->assertJsonMissingPath('data.unavailable_items.0.available_quantity');

        $this->assertSame(5, (int) $balance->fresh()->quantity);
        $this->assertSame(2, (int) $balance->fresh()->reserved_quantity);
        $this->assertSame(3, $balance->fresh()->availableQuantity());
    }

    /** @return array<string, string> */
    private function checkoutPayload(string $priceReviewToken): array
    {
        return [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $priceReviewToken,
        ];
    }
}
