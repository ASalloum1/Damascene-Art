<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\Product;
use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\CreatesShippedOnlineOrders;
use Tests\TestCase;

/**
 * #194, #301: a refused order is not a "Received order" (GLOSSARY). Its customer can neither
 * review its products or the store service for it, nor open a return request on it, and no
 * branch can take a return of it.
 */
class RefusedOrderIsNotReceivedSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use CreatesShippedOnlineOrders;
    use RefreshDatabase;

    private const CUSTOMER = 'refused-customer@example.com';

    private User $onlineManager;

    private User $branchManager;

    private Product $product;

    private Cart $order;

    protected function setUp(): void
    {
        parent::setUp();
        $this->onlineManager = $this->createRefusingOnlineManager();
        [$this->branchManager, , $branch] = $this->createStoreManagerWithStore('refused-branch@example.com', 'Bab Touma');
        $this->product = $this->onlineStockProduct($branch, 'Refused Lantern');
        $this->order = $this->refusedOnlineOrder($this->onlineManager, $this->product, self::CUSTOMER);
    }

    public function test_the_customer_cannot_review_a_product_of_a_refused_order(): void
    {
        $this->signInPortal($this->customerUser());
        $this->getJson("/api/customers/products/{$this->product->id}/reviews/mine")
            ->assertOk()
            ->assertJsonPath('data.eligible', false);
        $this->postJson("/api/customers/products/{$this->product->id}/reviews", ['rating' => 1, 'text' => 'Refused it at the door.'])
            ->assertForbidden();
        $this->assertDatabaseCount('rate_feedback_products', 0);
    }

    public function test_the_customer_cannot_rate_the_store_service_for_a_refused_order(): void
    {
        $this->signInPortal($this->customerUser());
        $this->getJson('/api/customers/store-feedback/pending')->assertOk()->assertJsonPath('data.order', null);
        $this->postJson('/api/customers/store-feedback', ['order_id' => $this->order->id, 'rating' => 2])
            ->assertStatus(422)
            ->assertJsonValidationErrors('order_id');
        $this->assertDatabaseCount('rate_feedbacks', 0);
    }

    public function test_no_return_can_be_requested_or_taken_on_a_refused_order(): void
    {
        $line = $this->order->productCarts()->sole();
        $this->signInPortal($this->customerUser())
            ->postJson('/api/customers/orders/'.$this->order->id.'/return-requests', [
                'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'reason' => 'customer_preference']],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('order');
        $this->assertDatabaseMissing('customer_return_requests', ['cart_id' => $this->order->id]);

        $this->signInPortal($this->branchManager)
            ->getJson('/api/store-manager/return-orders?order_number='.$this->order->order_number)
            ->assertStatus(422)
            ->assertJsonValidationErrors('order_status');
    }

    public function test_the_customer_sees_the_refused_status_without_a_return_window(): void
    {
        $this->signInPortal($this->customerUser())->getJson('/api/customers/orders/'.$this->order->id)
            ->assertOk()
            ->assertJsonPath('data.order.status', 'refused')
            ->assertJsonPath('data.order.status_label', 'مرفوض عند الاستلام')
            ->assertJsonPath('data.order.delivered_at', null)
            ->assertJsonPath('data.order.return_window', null)
            ->assertJsonPath('data.order.return_request', null);
        $this->assertSame('online', Store::query()->find($this->order->refusal->destination_store_id)?->kind);
    }

    private function customerUser(): User
    {
        return User::query()->where('email', self::CUSTOMER)->firstOrFail();
    }
}
