<?php

namespace Tests\Feature\customers;

use App\Models\Address;
use App\Models\Cart;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class CartPriceRecalculationTest extends TestCase
{
    use RefreshDatabase;

    public function test_cart_reads_show_current_prices_and_a_review_token_without_replacing_the_added_price(): void
    {
        [$customerUser] = $this->createCustomer();
        $product = $this->createProduct();

        $this->signInPortal($customerUser);

        $added = $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 1,
        ]);
        $added->assertCreated();
        $productCartId = $added->json('data.product_cart.id');

        $product->forceFill(['new_price' => 60])->save();

        $cartResponse = $this->getJson('/api/customers/carts/in-progres');
        $summaryResponse = $this->getJson('/api/customers/cart-summary');

        $cartResponse->assertOk();
        $summaryResponse->assertOk();
        $this->assertSame(60.0, (float) $cartResponse->json('data.cart.total_price_before_coupon'));
        $this->assertSame(60.0, (float) $summaryResponse->json('data.subtotal'));
        $this->assertSame(60.0, (float) $cartResponse->json('data.product_carts.0.current_unit_price'));
        $this->assertSame(60.0, (float) $cartResponse->json('data.product_carts.0.current_sum_price'));
        $this->assertTrue($cartResponse->json('data.cart.price_review_required'));
        $this->assertMatchesRegularExpression('/^[a-f0-9]{64}$/', $summaryResponse->json('data.price_review_token'));
        $this->assertTrue($summaryResponse->json('data.price_review_required'));
        $this->assertDatabaseHas('product_carts', [
            'id' => $productCartId,
            'sum_price' => 80,
        ]);
    }

    public function test_checkout_rejects_a_stale_review_after_price_returns_to_the_added_price(): void
    {
        [$customerUser] = $this->createCustomer();
        $product = $this->createProduct();

        $this->signInPortal($customerUser);

        $added = $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 1,
        ]);
        $added->assertCreated();

        $firstQuote = $this->getJson('/api/customers/cart-summary')->assertOk();
        $product->forceFill(['new_price' => 60])->save();

        $firstAttempt = $this->postJson('/api/customers/checkout', $this->checkoutPayload(
            $firstQuote->json('data.price_review_token'),
        ));

        $firstAttempt
            ->assertStatus(409)
            ->assertJsonPath('message', 'Cart prices changed. Review the current prices before confirming.');
        $this->assertDatabaseHas('carts', [
            'id' => $added->json('data.cart.id'),
            'status' => 'in-progres',
            'total_price_before_coupon' => 80,
        ]);
        $this->assertSame('Cart', $customerUser->fresh()->first_name);
        $this->assertDatabaseHas('products', ['id' => $product->id, 'amount' => 5]);

        $secondQuote = $this->getJson('/api/customers/cart-summary')->assertOk();
        $this->assertTrue($secondQuote->json('data.price_review_required'));
        $product->forceFill(['new_price' => 80])->save();
        $returnedToAddedPriceQuote = $this->getJson('/api/customers/cart-summary')->assertOk();
        $this->assertFalse($returnedToAddedPriceQuote->json('data.price_review_required'));

        $secondAttempt = $this->postJson('/api/customers/checkout', $this->checkoutPayload(
            $secondQuote->json('data.price_review_token'),
        ));

        $secondAttempt->assertStatus(409);
        $this->assertDatabaseHas('carts', [
            'id' => $added->json('data.cart.id'),
            'status' => 'in-progres',
        ]);
        $this->assertDatabaseHas('products', ['id' => $product->id, 'amount' => 5]);

        $finalQuote = $this->getJson('/api/customers/cart-summary')->assertOk();
        $this->assertFalse($finalQuote->json('data.price_review_required'));
        $confirmed = $this->postJson('/api/customers/checkout', $this->checkoutPayload(
            $finalQuote->json('data.price_review_token'),
        ));

        $confirmed->assertCreated()->assertJsonPath('data.order.subtotal', 80);
        $this->assertDatabaseHas('carts', [
            'id' => $added->json('data.cart.id'),
            'status' => 'new',
            'total_price_before_coupon' => 80,
        ]);
    }

    public function test_checkout_does_not_reuse_a_review_token_after_cart_edits_return_to_the_same_quantity(): void
    {
        [$customerUser] = $this->createCustomer();
        $product = $this->createProduct();

        $this->signInPortal($customerUser);

        $added = $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 1,
        ]);
        $added->assertCreated();
        $productCartId = $added->json('data.product_cart.id');
        $reviewedQuote = $this->getJson('/api/customers/cart-summary')->assertOk();

        $this->postJson('/api/customers/product-carts/plus-one', [
            'product_cart_id' => $productCartId,
        ])->assertOk();
        $this->postJson('/api/customers/product-carts/minus-one', [
            'product_cart_id' => $productCartId,
        ])->assertOk();

        $response = $this->postJson('/api/customers/checkout', $this->checkoutPayload(
            $reviewedQuote->json('data.price_review_token'),
        ));

        $response
            ->assertStatus(409)
            ->assertJsonPath('message', 'Cart prices changed. Review the current prices before confirming.');
        $this->assertDatabaseHas('carts', [
            'id' => $added->json('data.cart.id'),
            'status' => 'in-progres',
        ]);
    }

    public function test_cart_expires_at_seven_days_after_the_last_item_change_and_reads_do_not_extend_it(): void
    {
        $startedAt = Carbon::parse('2026-11-01 10:00:00');
        Carbon::setTestNow($startedAt);

        try {
            [$customerUser] = $this->createCustomer();
            $product = $this->createProduct();
            $this->signInPortal($customerUser);

            $added = $this->postJson('/api/customers/product-carts', [
                'product_id' => $product->id,
                'count' => 1,
            ]);
            $added->assertCreated();
            $cartId = $added->json('data.cart.id');
            $lastItemsChangedAt = $added->json('data.cart.last_items_changed_at');

            Carbon::setTestNow($startedAt->copy()->addDays(7)->subSecond());
            $this->signInPortal($customerUser);
            $beforeBoundary = $this->getJson('/api/customers/carts/in-progres')->assertOk();
            $this->assertSame($cartId, $beforeBoundary->json('data.cart.id'));
            $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonPath('data.count', 1);
            $this->assertSame($lastItemsChangedAt, Cart::query()->findOrFail($cartId)->last_items_changed_at->toJSON());

            Carbon::setTestNow($startedAt->copy()->addDays(7));
            $expiredCart = $this->getJson('/api/customers/carts/in-progres')->assertOk();
            $expiredCart->assertJsonPath('data.cart', null)->assertJsonPath('data.product_carts', []);
            $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonPath('data.count', 0);
            $this->assertDatabaseHas('carts', ['id' => $cartId, 'status' => 'in-progres']);

            $restarted = $this->postJson('/api/customers/product-carts', [
                'product_id' => $product->id,
                'count' => 1,
            ]);

            $restarted->assertCreated();
            $this->assertNotSame($cartId, $restarted->json('data.cart.id'));
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_quantity_change_starts_a_new_seven_day_expiry_window(): void
    {
        $startedAt = Carbon::parse('2026-11-01 10:00:00');
        Carbon::setTestNow($startedAt);

        try {
            [$customerUser] = $this->createCustomer();
            $product = $this->createProduct();
            $this->signInPortal($customerUser);

            $added = $this->postJson('/api/customers/product-carts', [
                'product_id' => $product->id,
                'count' => 1,
            ]);
            $added->assertCreated();
            $cartId = $added->json('data.cart.id');
            $productCartId = $added->json('data.product_cart.id');

            Carbon::setTestNow($startedAt->copy()->addDays(6));
            $this->signInPortal($customerUser);
            $this->postJson('/api/customers/product-carts/plus-one', [
                'product_cart_id' => $productCartId,
            ])->assertOk();

            Carbon::setTestNow($startedAt->copy()->addDays(13)->subSecond());
            $this->signInPortal($customerUser);
            $beforeNewBoundary = $this->getJson('/api/customers/carts/in-progres')->assertOk();
            $this->assertSame($cartId, $beforeNewBoundary->json('data.cart.id'));

            Carbon::setTestNow($startedAt->copy()->addDays(13));
            $this->getJson('/api/customers/carts/in-progres')
                ->assertOk()
                ->assertJsonPath('data.cart', null);
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_removing_the_last_unit_after_a_price_change_leaves_a_zero_total(): void
    {
        [$customerUser] = $this->createCustomer();
        $product = $this->createProduct();

        $this->signInPortal($customerUser);

        $added = $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 1,
        ]);

        $added->assertCreated();
        $cartId = $added->json('data.cart.id');
        $productCartId = $added->json('data.product_cart.id');

        $product->forceFill(['new_price' => 60])->save();

        $removed = $this->postJson('/api/customers/product-carts/minus-one', [
            'product_cart_id' => $productCartId,
        ]);

        $removed->assertOk()->assertJsonPath('data.product_cart', null);
        $this->assertSame(0.0, (float) $removed->json('data.cart.total_price_before_coupon'));
        $this->assertSame(0.0, (float) $removed->json('data.cart.total_price_after_coupon'));

        $summary = $this->getJson('/api/customers/carts/in-progres');

        $summary->assertOk()->assertJsonPath('data.product_carts', []);
        $this->assertSame(0.0, (float) $summary->json('data.cart.total_price_before_coupon'));
        $this->assertDatabaseHas('carts', [
            'id' => $cartId,
            'total_price_before_coupon' => 0,
            'total_price_after_coupon' => 0,
        ]);
    }

    /** The customer sees no price on a sold-out line (#375), so no total may count it. */
    public function test_a_sold_out_line_is_left_out_of_every_total_the_customer_sees(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $soldOut = $this->createProduct();
        $available = Product::query()->create([
            'category_id' => $soldOut->category_id,
            'name' => 'Copper Tray',
            'old_price' => 50,
            'amount' => 5,
            'status' => 'available',
        ]);
        Coupon::query()->create(['name' => 'Ten', 'code' => 'TEN', 'type' => 'percentage', 'value' => 10, 'is_active' => true]);

        $this->signInPortal($customerUser);
        $this->postJson('/api/customers/product-carts', ['product_id' => $soldOut->id, 'count' => 1])->assertCreated();
        $line = $this->postJson('/api/customers/product-carts', ['product_id' => $available->id, 'count' => 1])
            ->assertCreated()->json('data.product_cart.id');
        $this->postJson('/api/customers/carts/apply-coupon', ['code' => 'TEN'])->assertOk();
        $soldOut->forceFill(['amount' => 0])->save();

        $summary = $this->getJson('/api/customers/cart-summary')->assertOk();
        $this->assertSame([50.0, 5.0, 45.0], [
            (float) $summary->json('data.subtotal'),
            (float) $summary->json('data.discount'),
            (float) $summary->json('data.total'),
        ]);
        $this->assertCartTotals(50, 45, $summary);
        $address = Address::query()->create(['customer_id' => $customer->id, 'country' => 'SY', 'city' => 'Damascus', 'street' => 'Bab Touma']);
        $quote = $this->postJson('/api/customers/checkout/quote', ['address_id' => $address->id, 'shipping_type' => 'standard'])->assertOk();
        $this->assertSame([50.0, 5.0, 45.0], [(float) $quote->json('data.subtotal'), (float) $quote->json('data.discount'), (float) $quote->json('data.total')]);
        $this->assertCartTotals(50, 45, $this->getJson('/api/customers/carts/in-progres')->assertOk());
        $this->assertCartTotals(100, 90, $this->postJson('/api/customers/product-carts/plus-one', ['product_cart_id' => $line])->assertOk());

        // Checkout still refuses the cart, and an order never leaves a line uncharged.
        $this->postJson('/api/customers/checkout', $this->checkoutPayload(null))->assertStatus(409);

        $soldOut->forceFill(['amount' => 5])->save();
        $this->assertCartTotals(180, 162, $this->getJson('/api/customers/cart-summary')->assertOk());
        $this->postJson('/api/customers/checkout', $this->checkoutPayload(null))->assertSuccessful();
        $this->assertDatabaseHas('carts', [
            'status' => 'new', 'total_price_before_coupon' => 180, 'total_price_after_coupon' => 162,
        ]);
    }

    /** No visible price changed, so there is none to accept, and no approval covers the hidden one (#375). */
    public function test_a_sold_out_line_asks_for_no_price_review_and_its_return_voids_the_token(): void
    {
        [$customerUser] = $this->createCustomer();
        $soldOut = $this->createProduct();
        $available = Product::query()->create([
            'category_id' => $soldOut->category_id, 'name' => 'Copper Tray', 'old_price' => 50, 'amount' => 5, 'status' => 'available',
        ]);
        $this->signInPortal($customerUser);
        foreach ([$soldOut, $available] as $product) {
            $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])->assertCreated();
        }
        $soldOut->forceFill(['amount' => 0, 'new_price' => 60])->save();

        $shown = $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.price_review_required', false);
        foreach ([null, $shown->json('data.price_review_token')] as $token) {
            $this->postJson('/api/customers/checkout', $this->checkoutPayload($token))
                ->assertStatus(409)->assertJsonPath('data.unavailable_items.0.product_id', $soldOut->id);
        }

        $soldOut->forceFill(['amount' => 5])->save();
        $this->postJson('/api/customers/checkout', $this->checkoutPayload($shown->json('data.price_review_token')))
            ->assertStatus(409)
            ->assertJsonPath('message', 'Cart prices changed. Review the current prices before confirming.');
        $this->getJson('/api/customers/cart-summary')->assertOk()->assertJsonPath('data.price_review_required', true);
    }

    public function test_a_deleted_products_line_shows_no_price_and_stops_the_order(): void
    {
        [$customerUser] = $this->createCustomer();
        $product = $this->createProduct();
        $this->signInPortal($customerUser);
        $cartId = $this->postJson('/api/customers/product-carts', ['product_id' => $product->id, 'count' => 1])
            ->assertCreated()->json('data.cart.id');
        $product->delete();

        $this->assertCartTotals(0, 0, $this->getJson('/api/customers/cart-summary')->assertOk()
            ->assertJsonPath('data.product_carts.0.customer_visible', false));
        $this->postJson('/api/customers/checkout', $this->checkoutPayload(null))
            ->assertStatus(409)->assertJsonPath('code', 'insufficient_stock');
        $this->assertDatabaseHas('carts', ['id' => $cartId, 'status' => 'in-progres']);
    }

    private function assertCartTotals(float $before, float $after, TestResponse $response): void
    {
        $this->assertSame([$before, $after], [
            (float) $response->json('data.cart.total_price_before_coupon'),
            (float) $response->json('data.cart.total_price_after_coupon'),
        ]);
    }

    /** @return array{0: User, 1: Customer} */
    private function createCustomer(): array
    {
        $user = User::query()->create([
            'first_name' => 'Cart',
            'last_name' => 'Customer',
            'phone' => '0999000000',
            'email' => 'cart-customer@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        $customer = Customer::query()->create(['user_id' => $user->id]);

        return [$user, $customer];
    }

    private function createProduct(): Product
    {
        $managerUser = User::query()->create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => '0999000001',
            'email' => 'cart-manager@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'store-manager',
            'status' => 'active',
        ]);

        $manager = StoreManager::query()->create([
            'user_id' => $managerUser->id,
            'status' => 'active',
        ]);

        $store = Store::query()->create([
            'store_manager_id' => $manager->id,
            'name' => 'Cart Test Store',
            'status' => 'active',
        ]);

        $category = Category::query()->create([
            'name' => 'Cart Test Category',
        ]);

        return Product::query()->create([
            'category_id' => $category->id,
            'name' => 'Mosaic Mirror',
            'old_price' => 100,
            'new_price' => 80,
            'amount' => 5,
            'image' => 'mosaic-mirror.jpg',
            'status' => 'available',
            'average_rate' => 4.5,
        ]);
    }

    /** @return array<string, mixed> */
    private function checkoutPayload(?string $priceReviewToken): array
    {
        return [
            'first_name' => 'Updated',
            'last_name' => 'Customer',
            'country' => 'SY',
            'phone' => '0999000000',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $priceReviewToken,
        ];
    }
}
