<?php

namespace Tests\Feature\customers;

use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OrderItemAllocation;
use App\Models\Store;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class AtomicCheckoutInventoryTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_shortage_identifies_the_product_without_disclosing_stock_or_partially_confirming(): void
    {
        [$customerUser] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $readyProduct = $this->createLegacyProduct($branch, 'Ready product', amount: 0);
        $shortProduct = $this->createLegacyProduct($branch, 'Limited product', amount: 0);

        $readyBalance = StoreStockBalance::query()->create([
            'product_id' => $readyProduct->id,
            'store_id' => $onlineStore->id,
            'quantity' => 1,
        ]);
        $shortBalance = StoreStockBalance::query()->create([
            'product_id' => $shortProduct->id,
            'store_id' => $branch->id,
            'quantity' => 5,
        ]);
        OnlineSourcePreference::query()->create([
            'store_id' => $branch->id,
            'enabled' => true,
        ]);
        OnlineProductSourcePreference::query()->create([
            'product_id' => $shortProduct->id,
            'store_id' => $branch->id,
            'visible' => true,
        ]);

        $this->signInPortal($customerUser);

        $this->postJson('/api/customers/product-carts', [
            'product_id' => $readyProduct->id,
            'count' => 1,
        ])->assertCreated();
        $this->postJson('/api/customers/product-carts', [
            'product_id' => $shortProduct->id,
            'count' => 5,
        ])->assertCreated();
        $cartSummary = $this->getJson('/api/customers/cart-summary')->assertOk();
        $cartId = $cartSummary->json('data.cart.id');
        $shortBalance->update(['quantity' => 2]);

        $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'country' => 'SY',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $cartSummary->json('data.price_review_token'),
        ])
            ->assertStatus(409)
            ->assertJsonPath('data.unavailable_items.0.product_id', $shortProduct->id)
            ->assertJsonMissingPath('data.unavailable_items.0.requested_quantity')
            ->assertJsonMissingPath('data.unavailable_items.0.available_quantity');

        $this->assertDatabaseCount('carts', 1);
        $this->assertDatabaseHas('carts', [
            'id' => $cartId,
            'status' => 'in-progres',
            'order_number' => null,
            'placed_at' => null,
        ]);
        $this->assertDatabaseHas('product_carts', [
            'cart_id' => $cartId,
            'product_id' => $readyProduct->id,
            'count' => 1,
        ]);
        $this->assertDatabaseHas('product_carts', [
            'cart_id' => $cartId,
            'product_id' => $shortProduct->id,
            'count' => 5,
        ]);
        $this->assertSame(1, (int) $readyBalance->fresh()->quantity);
        $this->assertSame(2, (int) $shortBalance->fresh()->quantity);
        $this->assertDatabaseMissing('shippings', ['cart_id' => $cartId]);
    }

    public function test_checkout_uses_online_stock_then_the_smallest_source_set_and_persists_each_line_allocation(): void
    {
        [$customerUser] = $this->createCustomer();
        [, , $sourceA] = $this->createStoreManagerWithStore('manager-a@example.com', 'Source A');
        [, , $sourceB] = $this->createStoreManagerWithStore('manager-b@example.com', 'Source B');
        [, , $sourceC] = $this->createStoreManagerWithStore('manager-c@example.com', 'Source C');
        [, , $sourceD] = $this->createStoreManagerWithStore('manager-d@example.com', 'Source D');
        [, , $sourceE] = $this->createStoreManagerWithStore('manager-e@example.com', 'Source E');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();

        $productA = $this->createLegacyProduct($sourceA, 'Product A', amount: 0);
        $productB = $this->createLegacyProduct($sourceA, 'Product B', amount: 0);
        $productC = $this->createLegacyProduct($sourceA, 'Product C', amount: 0);

        StoreStockBalance::query()->create([
            'product_id' => $productA->id,
            'store_id' => $onlineStore->id,
            'quantity' => 1,
        ]);

        $stock = [
            [$productA, $sourceA, 1],
            [$productB, $sourceB, 1],
            [$productA, $sourceC, 1],
            [$productB, $sourceC, 1],
            [$productC, $sourceD, 5],
            [$productC, $sourceE, 3],
        ];
        foreach ($stock as [$product, $source, $quantity]) {
            StoreStockBalance::query()->create([
                'product_id' => $product->id,
                'store_id' => $source->id,
                'quantity' => $quantity,
            ]);
            OnlineProductSourcePreference::query()->create([
                'product_id' => $product->id,
                'store_id' => $source->id,
                'visible' => true,
            ]);
        }

        foreach ([
            [$sourceA, 3],
            [$sourceB, 2],
            [$sourceC, 4],
            [$sourceD, 2],
            [$sourceE, 1],
        ] as [$source, $rank]) {
            $preference = OnlineSourcePreference::query()->firstOrNew(['store_id' => $source->id]);
            $preference->forceFill(['enabled' => true, 'sort_order' => $rank])->save();
        }

        $this->signInPortal($customerUser);
        foreach ([[$productA, 2], [$productB, 1], [$productC, 1]] as [$product, $quantity]) {
            $this->postJson('/api/customers/product-carts', [
                'product_id' => $product->id,
                'count' => $quantity,
            ])->assertCreated();
        }
        $cartSummary = $this->getJson('/api/customers/cart-summary')->assertOk();

        $order = $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'country' => 'SY',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $cartSummary->json('data.price_review_token'),
        ])
            ->assertCreated()
            ->json('data.order');

        $lines = collect($order['product_carts'])->keyBy('product_id');
        self::assertSame([
            ['store_id' => $onlineStore->id, 'quantity' => 1, 'stock_type' => 'location'],
            ['store_id' => $sourceC->id, 'quantity' => 1, 'stock_type' => 'location'],
        ], $this->sources($lines[$productA->id]['id']));
        self::assertSame([
            ['store_id' => $sourceC->id, 'quantity' => 1, 'stock_type' => 'location'],
        ], $this->sources($lines[$productB->id]['id']));
        self::assertSame([
            ['store_id' => $sourceD->id, 'quantity' => 1, 'stock_type' => 'location'],
        ], $this->sources($lines[$productC->id]['id']));
    }

    public function test_checkout_uses_manager_rank_to_break_equal_stock_ties_for_one_product(): void
    {
        [$customerUser] = $this->createCustomer();
        [, , $sourceA] = $this->createStoreManagerWithStore('manager-a@example.com', 'Source A');
        [, , $sourceB] = $this->createStoreManagerWithStore('manager-b@example.com', 'Source B');
        $product = $this->createLegacyProduct($sourceA, 'Ranked product', amount: 0);

        foreach ([[$sourceA, 2], [$sourceB, 1]] as [$source, $rank]) {
            StoreStockBalance::query()->create([
                'product_id' => $product->id,
                'store_id' => $source->id,
                'quantity' => 1,
            ]);
            OnlineSourcePreference::query()->create([
                'store_id' => $source->id,
                'enabled' => true,
                'sort_order' => $rank,
            ]);
            OnlineProductSourcePreference::query()->create([
                'product_id' => $product->id,
                'store_id' => $source->id,
                'visible' => true,
            ]);
        }

        $this->signInPortal($customerUser);
        $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 1,
        ])->assertCreated();
        $summary = $this->getJson('/api/customers/cart-summary')->assertOk();

        $order = $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'country' => 'SY',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $summary->json('data.price_review_token'),
        ])
            ->assertCreated()
            ->json('data.order');

        self::assertSame([
            ['store_id' => $sourceB->id, 'quantity' => 1, 'stock_type' => 'location'],
        ], $this->sources($order['product_carts'][0]['id']));
    }

    /** @return list<array<string, mixed>> where the pieces of a line come from: the customer's answer does not say it */
    private function sources(int $line): array
    {
        return OrderItemAllocation::query()->where('product_cart_id', $line)->orderBy('id')->get()
            ->map(fn (OrderItemAllocation $source): array => $source->only(['store_id', 'quantity', 'stock_type']))->all();
    }
}
