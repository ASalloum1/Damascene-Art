<?php

namespace Tests\Feature\storeManagers;

use App\Models\Cart;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\backoffice\PointOfSaleService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class PosCheckoutStockCompetitionTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_online_checkout_cannot_take_the_last_unit_after_pos_confirms_first(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        [$customer] = $this->createCustomer();
        $product = $this->createLegacyProduct($branch, 'Last Unit Bowl', amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 1,
        ]);
        $this->enableOnlineSource($branch, $product);

        $this->signInPortal($customer);
        $this->addProductToCustomerCart($product->id);
        $summary = $this->getJson('/api/customers/cart-summary')->assertOk();
        $this->confirmPosSale($manager, $branch, $product);

        $this->postJson('/api/customers/checkout', $this->checkoutPayload($summary->json('data.price_review_token')))
            ->assertStatus(409)
            ->assertJsonPath('data.unavailable_items.0.product_id', $product->id)
            ->assertJsonMissingPath('data.unavailable_items.0.available_quantity');

        $this->assertSame(0, (int) $balance->fresh()->quantity);
        $this->assertDatabaseCount('in_store_sales', 1);
        $this->assertDatabaseCount('in_store_sale_items', 1);
        $this->assertDatabaseCount('treasury_movements', 1);
        $this->assertDatabaseCount('shippings', 0);
    }

    public function test_pos_cannot_take_the_last_unit_after_online_checkout_confirms_first(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        [$customer] = $this->createCustomer();
        $product = $this->createLegacyProduct($branch, 'Last Unit Bowl', amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 1,
        ]);
        $this->enableOnlineSource($branch, $product);

        $this->signInPortal($customer);
        $this->addProductToCustomerCart($product->id);
        $summary = $this->getJson('/api/customers/cart-summary')->assertOk();
        $checkout = $this->postJson('/api/customers/checkout', $this->checkoutPayload($summary->json('data.price_review_token')))
            ->assertCreated();
        $cartId = $checkout->json('data.order.id');

        try {
            $this->confirmPosSale($manager, $branch, $product);
            $this->fail('The POS sale took a unit the online order already holds.');
        } catch (HttpException $exception) {
            $this->assertSame(409, $exception->getStatusCode());
        }

        $this->assertSame(0, (int) $balance->fresh()->quantity);
        self::assertNotNull(Cart::query()->findOrFail($cartId)->placed_at);
        $this->assertDatabaseCount('order_item_allocations', 1);
        $this->assertDatabaseCount('in_store_sales', 0);
        $this->assertDatabaseCount('in_store_sale_items', 0);
        $this->assertDatabaseCount('treasury_movements', 0);
    }

    /**
     * Confirm one unit through the sale service behind the POS draft's `pos/draft/sale`
     * endpoint (the legacy `POST pos/sales` route had no caller and was removed in #243).
     */
    private function confirmPosSale(User $manager, Store $branch, Product $product): void
    {
        app(PointOfSaleService::class)->confirmSale($branch, $manager, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
            'final_total' => 120,
        ]);
    }

    private function enableOnlineSource(Store $branch, Product $product): void
    {
        OnlineSourcePreference::query()->create([
            'store_id' => $branch->id,
            'enabled' => true,
        ]);
        OnlineProductSourcePreference::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'visible' => true,
        ]);
    }

    private function addProductToCustomerCart(int $productId): void
    {
        $this->postJson('/api/customers/product-carts', [
            'product_id' => $productId,
            'count' => 1,
        ])->assertCreated();
    }

    /** @return array<string, string> */
    private function checkoutPayload(?string $priceReviewToken): array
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
            'price_review_token' => (string) $priceReviewToken,
        ];
    }
}
