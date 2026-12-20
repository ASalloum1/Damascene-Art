<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Support\ApiPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #297/#300: an online order can be returned until the end of the 3rd Damascus day after its
 * delivery day. Delivered at 21:30 UTC on 2026-12-15 (00:30 on the 16th in Damascus), the window
 * closes after 2026-12-19 23:59:59 Damascus = 2026-12-19 20:59:59 UTC.
 */
class ReturnWindowSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const DELIVERED = '2026-12-15 21:30:00';

    private const LAST_OPEN = '2026-12-19 20:59:59';

    private const FIRST_CLOSED = '2026-12-19 21:00:00';

    public function test_international_delivery_has_no_return_action_or_branch_return_even_on_delivery_day(): void
    {
        [$customerUser, $customer] = $this->createCustomer('abroad@example.com');
        [$manager, , $branch] = $this->createStoreManagerWithStore('branch@example.com', 'Window Branch');
        $product = $this->createLegacyProduct($branch, 'Window Vase', oldPrice: 100, newPrice: 100, amount: 0);
        $this->travelTo(self::DELIVERED);
        $order = $this->deliveredOrder($customer->id, 'ORD-BEIRUT', $product->id, 1);
        $order->shipping()->create(['country' => 'Lebanon', 'city' => 'Beirut']);
        $unit = ['product_cart_id' => $this->line($order)->id, 'unit_ordinal' => 1, 'reason' => 'customer_preference'];
        $path = '/api/customers/orders/'.$order->id;

        $this->signInPortal($customerUser)->postJson($path.'/return-requests', ['items' => [$unit]])
            ->assertUnprocessable()->assertJsonValidationErrors('international_order');
        $this->getJson($path)->assertOk()->assertJsonPath('data.order.return_window', null);
        $this->signInPortal($manager)->getJson('/api/store-manager/return-orders?order_number=ORD-BEIRUT')
            ->assertUnprocessable()->assertJsonValidationErrors('international_order');
        $this->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [$unit + ['decision' => 'accepted_sellable']],
        ])->assertUnprocessable()->assertJsonValidationErrors('international_order');
        $this->travelTo(self::FIRST_CLOSED);
        $this->signInPortal($manager)->getJson('/api/store-manager/return-orders?order_number=ORD-BEIRUT')
            ->assertUnprocessable()->assertJsonValidationErrors('international_order')->assertJsonMissingPath('return_window');
        $this->assertDatabaseCount('customer_return_requests', 0);
        $this->assertDatabaseCount('customer_return_visits', 0);
    }

    public function test_customer_return_request_closes_after_the_third_damascus_day(): void
    {
        [$customerUser, $customer] = $this->createCustomer('window-request@example.com');
        [, , $branch] = $this->createStoreManagerWithStore('window-request-branch@example.com', 'Window Branch');
        $product = $this->createLegacyProduct($branch, 'Window Vase', oldPrice: 100, newPrice: 100, amount: 0);
        $this->travelTo(self::DELIVERED);
        $open = $this->deliveredOrder($customer->id, 'ORD-WINDOW-OPEN', $product->id, 2);
        $closed = $this->deliveredOrder($customer->id, 'ORD-WINDOW-CLOSED', $product->id, 2);

        $this->travelTo(self::LAST_OPEN);
        $this->signInPortal($customerUser)->postJson('/api/customers/orders/'.$open->id.'/return-requests', [
            'items' => [['product_cart_id' => $this->line($open)->id, 'unit_ordinal' => 1, 'reason' => 'customer_preference']],
        ])->assertCreated();

        $this->travelTo(self::FIRST_CLOSED);
        $this->signInPortal($customerUser)->postJson('/api/customers/orders/'.$closed->id.'/return-requests', [
            'items' => [['product_cart_id' => $this->line($closed)->id, 'unit_ordinal' => 1, 'reason' => 'customer_preference']],
        ])->assertStatus(422)
            ->assertJsonValidationErrors('return_window')
            ->assertJsonPath('errors.return_window.0', 'The 3-day return period for this order ended on 2026-12-19.')
            ->assertJsonPath('return_window.ends_on', '2026-12-19');
        $this->assertDatabaseMissing('customer_return_requests', ['cart_id' => $closed->id]);
    }

    public function test_branch_lookup_draft_edit_and_confirmation_close_after_the_third_damascus_day(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('window-branch@example.com', 'Window Branch');
        [, $customer] = $this->createCustomer('window-branch-customer@example.com');
        $product = $this->createLegacyProduct($branch, 'Window Vase', oldPrice: 100, newPrice: 100, amount: 0);
        $this->travelTo(self::DELIVERED);
        $order = $this->deliveredOrder($customer->id, 'ORD-WINDOW-BRANCH', $product->id, 2);
        $line = $this->line($order);

        $this->travelTo(self::LAST_OPEN);
        $this->signInPortal($manager)->getJson('/api/store-manager/return-orders?order_number='.$order->order_number)->assertOk();
        $draft = $this->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'reason' => 'customer_preference']],
        ])->assertCreated();
        $visitId = $draft->json('data.visit.id');
        $this->getJson('/api/store-manager/return-visits')->assertOk()->assertJsonPath('data.drafts.0.return_expired_on', null);

        $this->travelTo(self::FIRST_CLOSED);
        $this->getJson('/api/store-manager/return-visits')->assertOk()->assertJsonPath('data.drafts.0.return_expired_on', '2026-12-19');
        $this->getJson('/api/store-manager/return-orders?order_number='.$order->order_number)
            ->assertStatus(422)->assertJsonValidationErrors('return_window')->assertJsonPath('return_window.ends_on', '2026-12-19');
        $this->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'decision' => 'accepted_sellable', 'reason' => 'customer_preference']],
        ])->assertStatus(422)->assertJsonValidationErrors('return_window');
        $this->patchJson('/api/store-manager/return-visits/'.$visitId, [
            'preview_fingerprint' => $draft->json('data.visit.preview_fingerprint'),
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'rejected', 'reason' => 'other']],
        ])->assertStatus(422)->assertJsonValidationErrors('return_window');
        $this->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', ['actual_paid' => 0])
            ->assertStatus(422)->assertJsonValidationErrors('return_window');

        $this->assertDatabaseHas('customer_return_visits', ['id' => $visitId, 'status' => 'draft']);
        $this->assertDatabaseCount('customer_return_unit_acceptances', 0);
        $this->assertSame('completed', $order->fresh()->status);
    }

    public function test_an_order_delivered_without_a_saved_date_starts_its_window_at_its_last_update(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('window-legacy@example.com', 'Window Branch');
        [, $customer] = $this->createCustomer('window-legacy-customer@example.com');
        $product = $this->createLegacyProduct($branch, 'Window Vase', oldPrice: 100, newPrice: 100, amount: 0);
        $this->travelTo(self::DELIVERED);
        $order = $this->deliveredOrder($customer->id, null, $product->id, 1);
        DB::table('carts')->where('id', $order->id)->update(['completed_at' => null, 'updated_at' => self::DELIVERED]);
        $number = ApiPresenter::orderNumber($order->fresh());

        // The first lookup saves the generated number; that save must not restart the window.
        $this->travelTo(self::LAST_OPEN);
        $this->signInPortal($manager)->getJson('/api/store-manager/return-orders?order_number='.$number)->assertOk();
        $this->assertDatabaseHas('carts', ['id' => $order->id, 'order_number' => $number, 'completed_at' => null]);

        $this->travelTo(self::FIRST_CLOSED);
        $this->getJson('/api/store-manager/return-orders?order_number='.$number)
            ->assertStatus(422)->assertJsonValidationErrors('return_window');
    }

    public function test_a_unit_promised_inside_the_window_can_still_be_brought_after_it(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('window-promise@example.com', 'Window Branch');
        [, $customer] = $this->createCustomer('window-promise-customer@example.com');
        $product = $this->createLegacyProduct($branch, 'Window Vase', oldPrice: 100, newPrice: 100, amount: 0);
        $this->travelTo(self::DELIVERED);
        $order = $this->deliveredOrder($customer->id, 'ORD-WINDOW-PROMISE', $product->id, 2);
        $line = $this->line($order);

        $this->travelTo(self::LAST_OPEN);
        $promise = $this->signInPortal($manager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'promised', 'reason' => 'customer_preference']],
        ])->assertCreated();
        $this->postJson('/api/store-manager/return-visits/'.$promise->json('data.visit.id').'/confirm', ['actual_paid' => 0])->assertOk();
        $promiseItemId = $promise->json('data.visit.items.0.id');

        $this->travelTo('2026-12-22 09:00:00');
        // The desk offers only the promised unit: the lookup says the window ended.
        $this->signInPortal($manager)->getJson('/api/store-manager/return-orders?order_number='.$order->order_number)->assertOk()
            ->assertJsonPath('data.order.return_window.open', false)
            ->assertJsonPath('data.order.items.0.units.0.open_promise_item_id', $promiseItemId)
            ->assertJsonPath('data.order.items.0.units.1.open_promise_item_id', null);
        $this->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [
                ['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'reason' => 'customer_preference', 'fulfills_visit_item_id' => $promiseItemId],
                ['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'decision' => 'accepted_sellable', 'reason' => 'customer_preference'],
            ],
        ])->assertStatus(422)->assertJsonValidationErrors('return_window');
        $receipt = $this->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'refund_amount' => 0, 'reason' => 'customer_preference', 'fulfills_visit_item_id' => $promiseItemId]],
        ])->assertCreated();
        $this->getJson('/api/store-manager/return-visits')->assertOk()->assertJsonPath('data.drafts.0.return_expired_on', null);
        $this->postJson('/api/store-manager/return-visits/'.$receipt->json('data.visit.id').'/confirm', ['actual_paid' => 0])->assertOk();

        $this->assertDatabaseHas('customer_return_visit_items', ['id' => $promiseItemId, 'promise_resolution' => 'fulfilled']);
        $this->assertDatabaseCount('customer_return_unit_acceptances', 1);
    }

    public function test_the_customer_order_carries_its_delivery_date_and_return_window(): void
    {
        [$customerUser, $customer] = $this->createCustomer('window-payload@example.com');
        [, , $branch] = $this->createStoreManagerWithStore('window-payload-branch@example.com', 'Window Branch');
        $product = $this->createLegacyProduct($branch, 'Window Vase', oldPrice: 100, newPrice: 100, amount: 0);
        $this->travelTo(self::DELIVERED);
        $order = $this->deliveredOrder($customer->id, 'ORD-WINDOW-PAYLOAD', $product->id, 1);
        $legacy = $this->deliveredOrder($customer->id, 'ORD-WINDOW-LEGACY', $product->id, 1);
        DB::table('carts')->where('id', $legacy->id)->update(['completed_at' => null, 'updated_at' => '2026-12-10 08:00:00']);

        $this->travelTo(self::LAST_OPEN);
        $this->signInPortal($customerUser)->getJson('/api/customers/orders/'.$order->id)->assertOk()
            ->assertJsonPath('data.order.delivered_at', '2026-12-15T21:30:00.000000Z')
            ->assertJsonPath('data.order.return_window', ['ends_at' => '2026-12-19T20:59:59Z', 'ends_on' => '2026-12-19', 'open' => true]);
        // A legacy delivery shows no date, and its window runs from the last update (#253, #297).
        $this->getJson('/api/customers/orders/'.$legacy->id)->assertOk()
            ->assertJsonPath('data.order.delivered_at', null)
            ->assertJsonPath('data.order.return_window.ends_on', '2026-12-13')
            ->assertJsonPath('data.order.return_window.open', false);

        $this->travelTo(self::FIRST_CLOSED);
        $this->signInPortal($customerUser)->getJson('/api/customers/orders')->assertOk()
            ->assertJsonPath('data.orders.0.return_window.open', false);
        $order->update(['status' => 'shipped']);
        $this->getJson('/api/customers/orders/'.$order->id)->assertOk()
            ->assertJsonPath('data.order.return_window', null);
    }

    private function deliveredOrder(int $customerId, ?string $orderNumber, int $productId, int $quantity): Cart
    {
        $order = Cart::query()->create([
            'customer_id' => $customerId,
            'status' => 'completed',
            'order_number' => $orderNumber,
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now()->subDays(2),
            'shipped_at' => now()->subDay(),
            'total_price_before_coupon' => 100 * $quantity,
            'total_price_after_coupon' => 100 * $quantity,
        ]);
        $order->productCarts()->create([
            'product_id' => $productId,
            'count' => $quantity,
            'sum_price' => 100 * $quantity,
            'product_snapshot' => ['product_id' => $productId, 'name' => 'Window Vase', 'price' => 100],
        ]);

        return $order;
    }

    private function line(Cart $order): ProductCart
    {
        return $order->productCarts()->firstOrFail();
    }
}
