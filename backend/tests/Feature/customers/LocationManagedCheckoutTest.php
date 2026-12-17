<?php

namespace Tests\Feature\customers;

use App\Events\FulfillmentStatusChanged;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class LocationManagedCheckoutTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_checkout_debits_the_selected_location_without_changing_legacy_product_amount(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 15)->setTime(21, 30));
        Event::fake([FulfillmentStatusChanged::class]);
        [$customerUser] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch, amount: 6);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 3,
        ]);
        OnlineSourcePreference::query()->create([
            'store_id' => $branch->id,
            'enabled' => true,
        ]);
        OnlineProductSourcePreference::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'visible' => true,
        ]);

        $this->signInPortal($customerUser);

        $added = $this->postJson('/api/customers/product-carts', [
            'product_id' => $product->id,
            'count' => 1,
        ])->assertCreated();
        $cartId = $added->json('data.cart.id');
        $quote = $this->getJson('/api/customers/cart-summary')->assertOk();

        $order = $this->postJson('/api/customers/checkout', [
            'first_name' => 'Changed',
            'last_name' => 'Name',
            'phone' => '0999555555',
            'country' => 'Syria',
            'street' => 'Changed street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'shipping_type' => 'standard',
            'payment_method' => 'cash_on_delivery',
            'price_review_token' => $quote->json('data.price_review_token'),
        ])
            ->assertCreated()
            ->json('data.order');

        $this->assertSame(sprintf('ORD-20261216-%04d', $cartId), $order['order_number']);
        $this->assertDatabaseHas('carts', [
            'id' => $cartId,
            'status' => 'new',
            'order_number' => $order['order_number'],
            'total_price_before_coupon' => 120,
        ]);
        $this->assertDatabaseHas('shippings', ['cart_id' => $cartId, 'shipping_type' => 'standard']);
        $this->assertSame('Changed', $customerUser->fresh()->first_name);
        $this->assertSame('Damascus', $customerUser->fresh()->address);
        $this->assertSame(6, (int) $product->fresh()->amount);
        $this->assertSame(2, (int) $balance->fresh()->quantity);
        $this->assertSame($branch->id, $order['product_carts'][0]['allocations'][0]['store_id']);
        $this->assertSame(1, $order['product_carts'][0]['allocations'][0]['quantity']);
        // 16.19: the new fulfillment task shows on the branch's open task page without a refresh.
        Event::assertDispatchedTimes(FulfillmentStatusChanged::class, 1);
        Event::assertDispatched(FulfillmentStatusChanged::class, fn (FulfillmentStatusChanged $event): bool => $event->orderId === $cartId);
    }
}
