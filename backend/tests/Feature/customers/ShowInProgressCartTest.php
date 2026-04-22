<?php

namespace Tests\Feature\customers;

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

class ShowInProgressCartTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_can_retrieve_his_in_progress_cart_with_product_carts(): void
    {
        [$customerUser, $customer] = $this->createCustomer('customer@example.com');
        $product = $this->createProduct('Mosaic Mirror', 80);

        $olderCart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 40,
            'total_price_after_coupon' => 40,
        ]);

        ProductCart::query()->create([
            'cart_id' => $olderCart->id,
            'count' => 1,
            'sum_price' => 40,
            'product_id' => $product->id,
        ]);

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 80,
            'total_price_after_coupon' => 80,
        ]);

        $productCart = ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 80,
            'product_id' => $product->id,
        ]);

        [$otherCustomerUser, $otherCustomer] = $this->createCustomer('other@example.com');
        unset($otherCustomerUser);

        $otherCart = Cart::query()->create([
            'customer_id' => $otherCustomer->id,
            'status' => 'in-progres',
            'total_price_before_coupon' => 50,
            'total_price_after_coupon' => 50,
        ]);

        ProductCart::query()->create([
            'cart_id' => $otherCart->id,
            'count' => 1,
            'sum_price' => 50,
            'product_id' => $product->id,
        ]);

        Sanctum::actingAs($customerUser);

        $response = $this->getJson('/api/customers/carts/in-progres');

        $response
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'In progress cart retrieved successfully.',
            ])
            ->assertJsonFragment([
                'id' => $cart->id,
                'customer_id' => $customer->id,
                'status' => 'in-progres',
            ])
            ->assertJsonFragment([
                'cart_id' => $cart->id,
                'product_id' => $product->id,
                'count' => 1,
            ])
            ->assertJsonStructure([
                'message',
                'data' => [
                    'cart' => [
                        'id',
                        'customer_id',
                        'status',
                        'feedback',
                        'rate',
                        'note',
                        'secondary_phone',
                        'coupon_name',
                        'total_price_after_coupon',
                        'total_price_before_coupon',
                        'created_at',
                        'updated_at',
                        'product_carts' => [
                            [
                                'id',
                                'cart_id',
                                'count',
                                'sum_price',
                                'product_id',
                                'created_at',
                                'updated_at',
                                'product' => [
                                    'id',
                                    'name',
                                ],
                            ],
                        ],
                    ],
                    'product_carts' => [
                        [
                            'id',
                            'cart_id',
                            'count',
                            'sum_price',
                            'product_id',
                            'created_at',
                            'updated_at',
                            'product' => [
                                'id',
                                'name',
                            ],
                        ],
                    ],
                ],
            ]);

        $this->assertSame($cart->id, $response->json('data.cart.id'));
        $this->assertNotSame($olderCart->id, $response->json('data.cart.id'));
        $this->assertNotSame($otherCart->id, $response->json('data.cart.id'));
        $this->assertSame($productCart->id, $response->json('data.product_carts.0.id'));
        $this->assertSame($cart->id, $response->json('data.product_carts.0.cart_id'));
    }

    public function test_customer_gets_null_when_he_has_no_in_progress_cart(): void
    {
        [$customerUser] = $this->createCustomer('customer@example.com');

        Sanctum::actingAs($customerUser);

        $response = $this->getJson('/api/customers/carts/in-progres');

        $response
            ->assertOk()
            ->assertJson([
                'message' => 'No in progress cart found.',
                'data' => [
                    'cart' => null,
                    'product_carts' => [],
                ],
            ]);
    }

    public function test_in_progress_cart_route_requires_authentication(): void
    {
        $response = $this->getJson('/api/customers/carts/in-progres');

        $response->assertStatus(401);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function createCustomer(string $email): array
    {
        $user = User::create([
            'first_name' => 'Cart',
            'last_name' => 'Customer',
            'phone' => '0999000000',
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
            'store_id' => $store->id,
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
