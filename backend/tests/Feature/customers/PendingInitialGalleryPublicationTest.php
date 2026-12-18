<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\ProductRequest;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class PendingInitialGalleryPublicationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_pending_initial_gallery_is_hidden_from_customer_catalog_and_cart_addition(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $visible = $this->createLegacyProduct($store, 'Visible product');
        $pending = $this->createPendingProduct($store, $manager->id, 'Pending product');

        $this->getJson('/api/customers/products')
            ->assertOk()
            ->assertJsonMissing(['id' => $pending->id]);
        $this->getJson('/api/customers/search?q=Pending%20product')
            ->assertOk()
            ->assertJsonMissing(['id' => $pending->id]);
        $this->getJson('/api/customers/categories/'.$pending->category_id.'/products')
            ->assertOk()
            ->assertJsonMissing(['id' => $pending->id]);
        $this->postJson('/api/customers/products/details', ['id' => $pending->id])->assertNotFound();

        [$customer] = $this->createCustomer();
        $this->signInPortal($customer);
        $this->postJson('/api/customers/wish-lists', ['product_id' => $pending->id])->assertNotFound();
        $this->postJson('/api/customers/product-carts', [
            'product_id' => $pending->id,
            'count' => 1,
        ])->assertNotFound();
        $this->postJson('/api/customers/product-carts', [
            'product_id' => $visible->id,
            'count' => 1,
        ])->assertCreated();
        $this->assertDatabaseCount('carts', 1);
        $this->assertDatabaseHas('product_carts', ['product_id' => $visible->id]);
        $this->assertDatabaseMissing('product_carts', ['product_id' => $pending->id]);
    }

    public function test_checkout_rechecks_a_stale_cart_line_for_pending_gallery_before_stock_changes(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        [$customerUser, $customer] = $this->createCustomer();
        $pending = $this->createPendingProduct($store, $manager->id, 'Pending purchase product');
        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 120,
            'product_id' => $pending->id,
        ]);

        $this->signInPortal($customerUser);
        $this->postJson('/api/customers/product-carts/plus-one', [
            'product_cart_id' => $line->id,
        ])->assertNotFound();
        $summary = $this->getJson('/api/customers/cart-summary')->assertOk();
        $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $summary->json('data.price_review_token'),
        ])->assertStatus(409);

        $this->assertSame('in-progres', $cart->fresh()->status);
        $this->assertNull($cart->fresh()->order_number);
        $this->assertSame(6, (int) $pending->fresh()->amount);
        $this->assertDatabaseMissing('shippings', ['cart_id' => $cart->id]);
        $this->assertDatabaseMissing('order_item_allocations', ['product_id' => $pending->id]);
    }

    public function test_legacy_hidden_status_is_excluded_and_rejected_at_cart_and_checkout(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        [$customerUser, $customer] = $this->createCustomer();
        $hidden = $this->createLegacyProduct($store, 'Legacy hidden product');
        $hidden->forceFill(['status' => ' HIDDEN '])->save();
        $amountBefore = (int) $hidden->fresh()->amount;

        $this->getJson('/api/customers/products')
            ->assertOk()
            ->assertJsonMissing(['id' => $hidden->id]);
        $this->getJson('/api/customers/search?q=Legacy%20hidden%20product')
            ->assertOk()
            ->assertJsonMissing(['id' => $hidden->id]);
        $this->postJson('/api/customers/products/details', ['id' => $hidden->id])->assertNotFound();

        $this->signInPortal($customerUser);
        $this->postJson('/api/customers/wish-lists', ['product_id' => $hidden->id])->assertNotFound();
        $this->postJson('/api/customers/product-carts', [
            'product_id' => $hidden->id,
            'count' => 1,
        ])->assertNotFound();
        $this->assertDatabaseCount('carts', 0);

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 120,
            'product_id' => $hidden->id,
        ]);

        $this->postJson('/api/customers/product-carts/plus-one', [
            'product_cart_id' => $line->id,
        ])->assertNotFound();
        $summary = $this->getJson('/api/customers/cart-summary')->assertOk();
        $this->postJson('/api/customers/checkout', [
            'first_name' => 'Rama',
            'last_name' => 'Ali',
            'phone' => '0999555555',
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $summary->json('data.price_review_token'),
        ])->assertStatus(409);

        $this->assertSame('in-progres', $cart->fresh()->status);
        $this->assertSame($amountBefore, (int) $hidden->fresh()->amount);
        $this->assertDatabaseMissing('shippings', ['cart_id' => $cart->id]);
        $this->assertDatabaseMissing('order_item_allocations', ['product_id' => $hidden->id]);
    }

    private function createPendingProduct($store, int $requesterId, string $name): Product
    {
        $request = ProductRequest::query()->create([
            'type' => 'addition',
            'status' => 'approved',
            'requester_id' => $requesterId,
            'requester_name' => 'Store Manager',
            'store_id' => $store->id,
            'quantity' => 1,
            'proposal' => [],
        ]);
        $product = $this->createLegacyProduct($store, $name);
        $product->forceFill(['pending_initial_gallery_request_id' => $request->id])->save();
        $request->forceFill(['resolved_product_id' => $product->id])->save();

        return $product->fresh();
    }
}
