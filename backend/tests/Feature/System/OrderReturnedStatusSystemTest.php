<?php

namespace Tests\Feature\System;

use App\Events\FulfillmentStatusChanged;
use App\Models\Cart;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #297 owner decision 2 (2026-12-18): an online order becomes «مرتجع» once every purchased unit
 * was accepted across confirmed return visits; a partial return stays «تم التسليم».
 */
class OrderReturnedStatusSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_the_order_becomes_returned_only_when_its_last_purchased_unit_is_accepted(): void
    {
        Event::fake([FulfillmentStatusChanged::class]);
        [$firstManager, , $firstBranch] = $this->createStoreManagerWithStore('flip-first@example.com', 'Flip First Branch');
        [$secondManager] = $this->createStoreManagerWithStore('flip-second@example.com', 'Flip Second Branch');
        [$customerUser, $customer] = $this->createCustomer('flip-customer@example.com');
        $product = $this->createLegacyProduct($firstBranch, 'Flip Vase', oldPrice: 100, newPrice: 100, amount: 0);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-FLIP-001',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
        ]);
        $line = $order->productCarts()->create([
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 200,
            'product_snapshot' => ['product_id' => $product->id, 'name' => 'Flip Vase', 'image' => 'flip.jpg', 'price' => 100],
        ]);
        $request = $this->signInPortal($customerUser)->postJson('/api/customers/orders/'.$order->id.'/return-requests', [
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'reason' => 'customer_preference']],
        ])->assertCreated();

        // One unit back, one rejected: a partial return stays delivered.
        $this->confirmVisit($firstManager, [
            ['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'reason' => 'customer_preference'],
            ['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'decision' => 'rejected', 'reason' => 'other'],
        ], $request->json('data.request.id'));
        $this->assertSame('completed', $order->fresh()->status);
        $this->assertNull($order->fresh()->returned_at);
        Event::assertNotDispatched(FulfillmentStatusChanged::class);

        // The last unit, at another branch: every purchased unit is back.
        $this->confirmVisit($secondManager, [
            ['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'decision' => 'accepted_damaged', 'reason' => 'arrival_damage'],
        ]);
        $this->assertSame('returned', $order->fresh()->status);
        $this->assertNotNull($order->fresh()->returned_at);
        Event::assertDispatched(FulfillmentStatusChanged::class, fn (FulfillmentStatusChanged $event): bool => $event->orderId === $order->id);

        // The customer keeps the return request on the returned order; nothing is left to request.
        $this->signInPortal($customerUser)->getJson('/api/customers/orders/'.$order->id)->assertOk()
            ->assertJsonPath('data.order.status', 'returned')
            ->assertJsonPath('data.order.return_request.reference_code', $request->json('data.request.reference_code'))
            ->assertJsonPath('data.order.return_window', null);
    }

    public function test_a_stale_draft_on_an_order_that_just_became_returned_accepts_nothing_more(): void
    {
        [$firstManager, , $firstBranch] = $this->createStoreManagerWithStore('flip-stale-first@example.com', 'Flip Stale First');
        [$secondManager] = $this->createStoreManagerWithStore('flip-stale-second@example.com', 'Flip Stale Second');
        [, $customer] = $this->createCustomer('flip-stale-customer@example.com');
        $product = $this->createLegacyProduct($firstBranch, 'Flip Bowl', oldPrice: 100, newPrice: 100, amount: 0);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-FLIP-001',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'total_price_before_coupon' => 100,
            'total_price_after_coupon' => 100,
        ]);
        $line = $order->productCarts()->create([
            'product_id' => $product->id,
            'count' => 1,
            'sum_price' => 100,
            'product_snapshot' => ['product_id' => $product->id, 'name' => 'Flip Bowl', 'image' => 'flip.jpg', 'price' => 100],
        ]);
        $unit = [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'reason' => 'customer_preference']];
        $stale = $this->signInPortal($secondManager)->postJson('/api/store-manager/return-visits', ['order_number' => 'ORD-FLIP-001', 'items' => $unit])->assertCreated();

        $this->confirmVisit($firstManager, $unit);
        $this->assertSame('returned', $order->fresh()->status);

        // The order is no longer delivered, so the other branch's draft is refused before any check on its units.
        $this->signInPortal($secondManager)->postJson('/api/store-manager/return-visits/'.$stale->json('data.visit.id').'/confirm', ['actual_paid' => 0])
            ->assertStatus(422)->assertJsonValidationErrors('order');
        $this->assertDatabaseCount('customer_return_unit_acceptances', 1);
    }

    /** @param array<int, array<string, mixed>> $items */
    private function confirmVisit($manager, array $items, ?int $requestId = null): void
    {
        $draft = $this->signInPortal($manager)->postJson('/api/store-manager/return-visits', [
            'order_number' => 'ORD-FLIP-001',
            ...($requestId ? ['return_request_id' => $requestId] : []),
            'items' => $items,
        ])->assertCreated();
        $this->postJson('/api/store-manager/return-visits/'.$draft->json('data.visit.id').'/confirm', ['actual_paid' => 0])->assertOk();
    }
}
