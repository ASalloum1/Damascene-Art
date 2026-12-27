<?php

namespace Tests\Feature\customers;

use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ReservedStockCheckoutTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_checkout_names_all_products_over_their_limits_together(): void
    {
        [$customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $hanging = $this->createLegacyProduct($branch, 'Wall Hanging', amount: 8);
        $tray = $this->createLegacyProduct($branch, 'Copper Tray', amount: 9);
        $this->signInPortal($customer);
        config(['cart.max_quantity_per_order' => 8]);
        foreach ([[$hanging, 2], [$tray, 6], [$hanging, 2]] as [$product, $count]) {
            $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => $count])->assertCreated();
        }
        $payload = $this->checkoutPayload($this->getJson('/api/customers/cart-summary')->json('data.price_review_token'));
        $hanging->update(['max_quantity_per_order' => 3]);
        config(['cart.max_quantity_per_order' => 5]);
        $response = $this->postJson('/api/customers/checkout', $payload)
            ->assertUnprocessable()->assertJsonPath('code', 'cart_quantity_limit')
            ->assertJsonCount(2, 'data.over_limit_items');
        $this->assertEqualsCanonicalizing([
            ['product_id' => $hanging->id, 'name' => 'Wall Hanging', 'max_quantity' => 3],
            ['product_id' => $tray->id, 'name' => 'Copper Tray', 'max_quantity' => 5],
        ], $response->json('data.over_limit_items'));
    }

    public function test_checkout_applies_the_current_product_and_single_unit_limits_across_saved_rows(): void
    {
        [$customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Tray', amount: 8);
        $this->signInPortal($customer);
        $this->addOnTwoLines($product, 2, 1);
        $payload = $this->checkoutPayload($this->getJson('/api/customers/cart-summary')->json('data.price_review_token'));
        $product->update(['max_quantity_per_order' => 2]);
        $this->postJson('/api/customers/checkout', $payload)->assertUnprocessable()->assertJsonPath('max_quantity', 2);
        $product->update(['amount' => 1]);
        $this->postJson('/api/customers/checkout', $payload)->assertUnprocessable()->assertJsonPath('max_quantity', 1);
        $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonPath('data.count', 3)
            ->assertJsonPath('data.product_carts.*.max_quantity', [1, 1]);
    }

    public function test_checkout_rechecks_a_lowered_limit_across_rows_before_allocating_stock(): void
    {
        [$customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, 'Large cart', amount: 12);
        $this->signInPortal($customer);
        config(['cart.max_quantity_per_order' => 8]);
        $this->addOnTwoLines($product, 4, 2);
        $summary = fn () => $this->getJson('/api/customers/cart-summary')->assertOk();
        $before = $summary();
        config(['cart.max_quantity_per_order' => 5]);
        $this->postJson('/api/customers/checkout', $this->checkoutPayload($before->json('data.price_review_token')))
            ->assertUnprocessable()->assertJsonPath('code', 'cart_quantity_limit')
            ->assertJsonPath('max_quantity', 5)->assertJsonValidationErrors('count');
        $summary()->assertJsonPath('data.count', 6)->assertJsonPath('data.product_carts.*.max_quantity', [5, 5]);
        $this->assertSame(12, (int) $product->fresh()->amount);
        $this->postJson('/api/customers/product-carts/minus-one', [
            'product_cart_id' => $before->json('data.product_carts.0.id'),
        ])->assertOk();
        $this->postJson('/api/customers/checkout', $this->checkoutPayload($summary()->json('data.price_review_token')))
            ->assertCreated()->assertJsonPath('data.order.items_count', 5);
        $this->assertSame(7, (int) $product->fresh()->amount);
    }

    /** A cart from before one product had one line. */
    private function addOnTwoLines(Product $product, int $first, int $second): void
    {
        $line = $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => $first])->assertCreated()->json('data.product_cart');
        ProductCart::query()->findOrFail($line['id'])->replicate()
            ->forceFill(['count' => $second, 'sum_price' => $line['current_unit_price'] * $second])->save();
    }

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
            ['store_id' => $branch->id, 'quantity' => 3, 'stock_type' => 'location'],
        ], $this->sources($order['product_carts'][0]['id']));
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
            'country' => 'SY',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $priceReviewToken,
        ];
    }

    /** @return list<array<string, mixed>> where the pieces of a line come from: the customer's answer does not say it */
    private function sources(int $line): array
    {
        return OrderItemAllocation::query()->where('product_cart_id', $line)->orderBy('id')->get()
            ->map(fn (OrderItemAllocation $source): array => $source->only(['store_id', 'quantity', 'stock_type']))->all();
    }
}
