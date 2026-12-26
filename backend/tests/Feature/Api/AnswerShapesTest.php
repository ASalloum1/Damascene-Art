<?php

namespace Tests\Feature\Api;

use App\Models\Product;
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
}
