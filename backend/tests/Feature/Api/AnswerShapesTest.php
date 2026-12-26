<?php

namespace Tests\Feature\Api;

use App\Models\Cart;
use App\Models\Product;
use App\Models\ProductCart;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** A field has one shape in every answer, and a customer gets no field that is the shop's own business. */
class AnswerShapesTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const INTERNAL = [
        'qr_enabled', 'online_hidden', 'product_images', 'position', 'is_active', 'pricing_revision', 'invoice_resends', 'invoice_resent_on',
        'shipped_by_user_id', 'cancelled_by_user_id', 'delivered_by_user_id',
    ];

    private Product $product;

    protected function setUp(): void
    {
        parent::setUp();
        [, , $store] = $this->createStoreManagerWithStore();
        $this->product = $this->createProduct($store);
    }

    public function test_a_customer_gets_no_internal_column(): void
    {
        [$user] = $this->createCustomer();
        $this->signInPortal($user);
        $line = $this->postJson('/api/customers/product-carts', ['product_id' => $this->product->id])->assertCreated();

        $answers = [
            $this->getJson('/api/customers/categories'),
            $line,
            $this->getJson('/api/customers/products'),
            $this->postJson('/api/customers/products/details', ['product_id' => $this->product->id]),
            $this->postJson('/api/customers/products/by-category', ['category_id' => $this->product->category_id]),
            $this->postJson('/api/customers/wish-lists', ['product_id' => $this->product->id]),
            $this->getJson('/api/customers/wish-lists'),
            $this->postJson('/api/customers/product-carts/plus-one', ['id' => $line->json('data.product_cart.id')]),
            $this->getJson('/api/customers/carts/in-progres'),
            $this->getJson('/api/customers/cart-summary'),
        ];
        foreach ($answers as $number => $answer) {
            $this->assertStringContainsString($number === 0 ? 'Handmade Decor' : 'Mosaic Mirror', $answer->assertSuccessful()->getContent());
            foreach (self::INTERNAL as $column) {
                $this->assertStringNotContainsString('"'.$column.'":', $answer->getContent());
            }
        }
    }

    public function test_a_product_without_a_category_says_so(): void
    {
        $this->product->update(['category_id' => null]);
        [$user] = $this->createCustomer();
        $this->signInPortal($user);

        $wish = $this->postJson('/api/customers/wish-lists', ['product_id' => $this->product->id])->assertCreated()->json('data.wish_list.product');
        $this->assertArrayHasKey('category', $wish);
        $this->assertNull($wish['category']);
    }

    public function test_the_product_of_an_order_line_is_never_an_empty_list(): void
    {
        [$user, $customer] = $this->createCustomer();
        $order = Cart::query()->create(['customer_id' => $customer->id, 'status' => 'new']);
        // Some saved copies hold nothing but the branch that sent the product, which a customer never sees.
        $line = ['cart_id' => $order->id, 'count' => 1, 'sum_price' => 120, 'product_snapshot' => ['store' => ['id' => 1, 'name' => 'Main Store']]];
        ProductCart::query()->create([...$line, 'product_id' => $this->product->id]);
        ProductCart::query()->create([...$line, 'product_id' => null]);

        $lines = $this->signInPortal($user)->getJson('/api/customers/orders/'.$order->id)->assertOk()->json('data.order.product_carts');
        $this->assertSame('Mosaic Mirror', $lines[0]['product']['name']);
        $this->assertNull($lines[1]['product']);
    }
}
