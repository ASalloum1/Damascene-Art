<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LatestOrdersTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_retrieve_his_latest_orders(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 15)->setTime(21, 30));
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $firstProduct = $this->createProduct('Mosaic Mirror', 95);
        $secondProduct = $this->createProduct('Damascus Lantern', 79);

        $oldCompletedCart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'feedback' => 'Delivered successfully.',
            'rate' => 5,
            'note' => 'Leave at the front desk.',
            'secondary_phone' => '0999000001',
            'coupon_name' => 'WELCOME10',
            'total_price_before_coupon' => 110,
            'total_price_after_coupon' => 95,
        ]);

        ProductCart::query()->create([
            'cart_id' => $oldCompletedCart->id,
            'count' => 1,
            'sum_price' => 95,
            'product_id' => $firstProduct->id,
        ]);

        Shipping::query()->create([
            'cart_id' => $oldCompletedCart->id,
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'shipping_type' => 'express',
        ]);

        $pendingCart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'pending',
            'feedback' => 'Waiting for confirmation.',
            'rate' => 4,
            'note' => 'Gift wrap requested.',
            'secondary_phone' => '0999000002',
            'coupon_name' => 'SPRING15',
            'total_price_before_coupon' => 158,
            'total_price_after_coupon' => 142,
        ]);

        ProductCart::query()->create([
            'cart_id' => $pendingCart->id,
            'count' => 2,
            'sum_price' => 158,
            'product_id' => $secondProduct->id,
        ]);

        Shipping::query()->create([
            'cart_id' => $pendingCart->id,
            'country' => 'Syria',
            'street' => 'Corniche Street',
            'city' => 'Latakia',
            'zip_code' => '20021',
            'shipping_type' => 'standard',
        ]);

        $inProgressCart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 79,
            'total_price_after_coupon' => 79,
        ]);

        ProductCart::query()->create([
            'cart_id' => $inProgressCart->id,
            'count' => 1,
            'sum_price' => 79,
            'product_id' => $secondProduct->id,
        ]);

        $processingCart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'processing',
            'feedback' => 'Preparing the order.',
            'rate' => 4,
            'note' => 'Deliver after 6 PM.',
            'secondary_phone' => '0999000003',
            'coupon_name' => 'COAST5',
            'total_price_before_coupon' => 95,
            // 86.02 + 12 + 30 adds up to 128.01999999999998 in floating point.
            'total_price_after_coupon' => 86.02,
        ]);

        ProductCart::query()->create([
            'cart_id' => $processingCart->id,
            'count' => 1,
            'sum_price' => 95,
            'product_id' => $firstProduct->id,
        ]);

        Shipping::query()->create([
            'cart_id' => $processingCart->id,
            'country' => 'Syria',
            'street' => 'Port Avenue',
            'city' => 'Tartus',
            'zip_code' => '30031',
            'shipping_type' => 'economy',
            'shipping_fee' => 12,
            'wrapping_type' => 'gift',
        ]);

        [$otherCustomerUser, $otherCustomer] = $this->createCustomer('other@example.com');
        unset($otherCustomerUser);

        $otherCustomerCart = Cart::query()->create([
            'customer_id' => $otherCustomer->id,
            'status' => 'completed',
            'total_price_before_coupon' => 500,
            'total_price_after_coupon' => 450,
        ]);

        ProductCart::query()->create([
            'cart_id' => $otherCustomerCart->id,
            'count' => 5,
            'sum_price' => 450,
            'product_id' => $firstProduct->id,
        ]);

        $this->signInPortal($customerUser);

        config(['shipping.default_rates.standard' => 999]);
        $this->getJson('/api/customers/orders/'.$processingCart->id)
            ->assertOk()
            ->assertJsonPath('data.order.shipping_cost', 12)
            ->assertJsonPath('data.order.wrapping_cost', 30)
            ->assertJsonPath('data.order.total_price', 128.02);

        $response = $this->getJson('/api/customers/orders/latest?limit=2');

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Latest orders retrieved successfully.',
            ])
            ->assertJsonCount(2, 'data.orders')
            ->assertJsonStructure([
                'message',
                'data' => [
                    'orders' => [
                        [
                            'id',
                            'order_number',
                            'status',
                            'coupon_name',
                            'feedback',
                            'rate',
                            'note',
                            'secondary_phone',
                            'items_count',
                            'products_count',
                            'total_price',
                            'total_price_before_coupon',
                            'total_price_after_coupon',
                            'shipping' => [
                                'id',
                                'country',
                                'street',
                                'city',
                                'zip_code',
                                'shipping_type',
                                'created_at',
                                'updated_at',
                            ],
                            'product_carts' => [
                                [
                                    'id',
                                    'cart_id',
                                    'product_id',
                                    'count',
                                    'sum_price',
                                    'created_at',
                                    'updated_at',
                                    'product' => [
                                        'id',
                                        'name',
                                        'image',
                                        'status',
                                        'old_price',
                                        'new_price',
                                    ],
                                ],
                            ],
                            'created_at',
                            'updated_at',
                        ],
                    ],
                ],
            ]);

        $this->assertSame(
            [$processingCart->id, $pendingCart->id],
            array_column($response->json('data.orders'), 'id'),
        );
        // The account page shows the same order number and total as «طلباتي»:
        // the merchandise after the coupon, plus shipping (12) and the gift wrapping (30),
        // to the cent.
        $this->assertSame(
            sprintf('ORD-20261216-%04d', $processingCart->id),
            $response->json('data.orders.0.order_number'),
        );
        $this->assertSame(128.02, $response->json('data.orders.0.total_price'));
        // The second order has no recorded shipping fee.
        $this->assertSame(142, $response->json('data.orders.1.total_price'));
        $this->assertSame('processing', $response->json('data.orders.0.status'));
        $this->assertSame(1, $response->json('data.orders.0.items_count'));
        $this->assertSame(1, $response->json('data.orders.0.products_count'));
        $this->assertSame('economy', $response->json('data.orders.0.shipping.shipping_type'));
        $this->assertSame($firstProduct->id, $response->json('data.orders.0.product_carts.0.product.id'));
        $this->assertSame(2, $response->json('data.orders.1.items_count'));
        $this->assertNotContains($inProgressCart->id, array_column($response->json('data.orders'), 'id'));
        $this->assertNotContains($otherCustomerCart->id, array_column($response->json('data.orders'), 'id'));
    }

    public function test_customer_gets_empty_latest_orders_when_he_has_no_previous_orders(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $product = $this->createProduct('Mosaic Mirror', 95);

        $inProgressCart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 95,
            'total_price_after_coupon' => 95,
        ]);

        ProductCart::query()->create([
            'cart_id' => $inProgressCart->id,
            'count' => 1,
            'sum_price' => 95,
            'product_id' => $product->id,
        ]);

        $this->signInPortal($customerUser);

        $response = $this->getJson('/api/customers/orders/latest');

        $response
            ->assertOk()
            ->assertJson([
                'message' => 'No previous orders found.',
                'data' => [
                    'orders' => [],
                ],
            ]);
    }

    public function test_latest_orders_route_requires_authentication(): void
    {
        $response = $this->getJson('/api/customers/orders/latest');

        $response->assertStatus(401);
    }

    public function test_latest_orders_route_validates_limit_query_parameter(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');

        $this->signInPortal($customerUser);

        $response = $this->getJson('/api/customers/orders/latest?limit=0');

        $response
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Validation failed.',
            ])
            ->assertJsonValidationErrors(['limit']);
    }

    public function test_latest_orders_are_dated_and_ordered_by_when_they_were_placed(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 15)->setTime(12, 0));
        [$customerUser, $customer] = $this->createCustomer('placed@example.com');
        $product = $this->createProduct('Mosaic Mirror', 95);

        // The cart opened long before checkout, so its created_at is days before its placed_at.
        $placedLater = new Cart;
        $placedLater->forceFill(['created_at' => '2026-12-01 09:00:00', 'updated_at' => '2026-12-14 11:00:00']);
        $placedLater->fill(['customer_id' => $customer->id, 'status' => 'new', 'placed_at' => '2026-12-14 11:00:00', 'total_price_before_coupon' => 95, 'total_price_after_coupon' => 95]);
        $placedLater->timestamps = false;
        $placedLater->save();

        // Opened and placed the same day, after the first cart opened but before it was placed.
        $placedEarlier = new Cart;
        $placedEarlier->forceFill(['created_at' => '2026-12-10 09:00:00', 'updated_at' => '2026-12-10 10:00:00']);
        $placedEarlier->fill(['customer_id' => $customer->id, 'status' => 'new', 'placed_at' => '2026-12-10 10:00:00', 'total_price_before_coupon' => 95, 'total_price_after_coupon' => 95]);
        $placedEarlier->timestamps = false;
        $placedEarlier->save();

        foreach ([$placedLater, $placedEarlier] as $cart) {
            ProductCart::query()->create(['cart_id' => $cart->id, 'count' => 1, 'sum_price' => 95, 'product_id' => $product->id]);
        }

        $this->signInPortal($customerUser);
        $orders = $this->getJson('/api/customers/orders/latest')->assertOk()->json('data.orders');

        $this->assertSame([$placedLater->id, $placedEarlier->id], array_column($orders, 'id'));
        $this->assertStringStartsWith('2026-12-14', (string) ($orders[0]['placed_at'] ?? ''));
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(string $email): array
    {
        $user = User::create([
            'first_name' => 'Orders',
            'last_name' => 'Customer',
            'phone' => fake()->numerify('0999######'),
            'email' => $email,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
        ]);

        $customer = Customer::create([
            'user_id' => $user->id,
        ]);

        return [$user, $customer];
    }

    private function createProduct(string $name, float $newPrice): Product
    {
        $storeManagerUser = User::create([
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'phone' => fake()->numerify('0999######'),
            'email' => fake()->unique()->safeEmail(),
            'password' => 'password123',
            'address' => 'Aleppo',
            'type' => 'store-manager',
        ]);

        $storeManager = StoreManager::create([
            'user_id' => $storeManagerUser->id,
            'status' => 'active',
        ]);

        $store = Store::create([
            'store_manager_id' => $storeManager->id,
            'name' => 'Damascene Store '.fake()->unique()->numerify('##'),
            'address' => 'Aleppo',
            'status' => 'open',
        ]);

        $category = Category::create([
            'name' => 'Decor '.fake()->unique()->numerify('##'),
        ]);

        return Product::create([
            'category_id' => $category->id,
            'name' => $name,
            'old_price' => $newPrice + 20,
            'new_price' => $newPrice,
            'amount' => 5,
            'image' => 'product.jpg',
            'status' => 'available',
            'average_rate' => 4.5,
        ]);
    }
}
