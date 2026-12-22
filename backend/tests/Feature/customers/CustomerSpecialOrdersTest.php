<?php

namespace Tests\Feature\customers;

use App\Models\Customer;
use App\Models\SpecialOrder;
use App\Services\admins\SpecialRequestStageService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #261: the customer reads their own custom orders and wholesale requests in «طلباتي».
 * Every follow-up stage before the decision reads as pending («بانتظار الموافقة»); after
 * it, the stage itself, with the agreed price once accepted.
 */
class CustomerSpecialOrdersTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_customer_lists_only_their_own_requests_newest_first(): void
    {
        [$user, $customer] = $this->createCustomer('own-requests@example.com');
        [, $other] = $this->createCustomer('other-requests@example.com');
        $older = $this->request($customer, ['created_at' => now()->subDays(2)]);
        $newer = $this->request($customer, ['type' => SpecialOrder::TYPE_WHOLESALE, 'created_at' => now()->subDay()]);
        $this->request($other);
        $this->signInPortal($user);

        $this->getJson('/api/customers/special-orders')
            ->assertOk()
            ->assertJsonCount(2, 'data.special_orders')
            ->assertJsonPath('data.special_orders.0.id', $newer->id)
            ->assertJsonPath('data.special_orders.0.type', 'wholesale')
            ->assertJsonPath('data.special_orders.1.id', $older->id)
            ->assertJsonPath('data.special_orders.1.type', 'custom')
            ->assertJsonPath('data.special_orders.1.items.0.description', 'Inlaid jewelry box')
            ->assertJsonPath('data.special_orders.1.budget', 450);
    }

    public function test_customer_tracking_retains_the_dates_of_acceptance_shipping_and_delivery(): void
    {
        [$user, $customer] = $this->createCustomer('stage-dates@example.com');
        $admin = $this->createAdmin();
        $order = $this->request($customer, ['status' => 'processing', 'agreed_price' => 80, 'decided_at' => now()]);
        $stages = app(SpecialRequestStageService::class);
        $shipped = now()->addDay()->startOfSecond();
        $this->travelTo($shipped);
        $stages->advance($order, 'shipped', $admin);
        $this->travel(2)->days();
        $stages->advance($order, 'completed', $admin, 80);
        $order->refresh();
        $this->signInPortal($user);

        $this->getJson('/api/customers/special-orders')
            ->assertOk()
            ->assertJsonPath('data.special_orders.0.stage_dates.processing', $order->decided_at->toISOString())
            ->assertJsonPath('data.special_orders.0.stage_dates.shipped', $shipped->toISOString())
            ->assertJsonPath('data.special_orders.0.stage_dates.completed', $order->collected_at->toISOString());
    }

    public function test_customer_opens_their_own_request(): void
    {
        [$user, $customer] = $this->createCustomer('own-request@example.com');
        $order = $this->request($customer, ['photo' => 'special-orders/reference.png']);
        $this->signInPortal($user);

        $this->getJson("/api/customers/special-orders/{$order->id}")
            ->assertOk()
            ->assertJsonPath('data.special_order.id', $order->id)
            ->assertJsonPath('data.special_order.customer_status', 'pending')
            ->assertJsonPath('data.special_order.items.0.quantity', 1)
            ->assertJsonPath('data.special_order.photo_url', '/storage/special-orders/reference.png');
    }

    public function test_customer_cannot_open_another_customers_request(): void
    {
        [$user] = $this->createCustomer('reader@example.com');
        [, $other] = $this->createCustomer('owner@example.com');
        $theirs = $this->request($other);
        $this->signInPortal($user);

        $this->getJson("/api/customers/special-orders/{$theirs->id}")
            ->assertNotFound()
            ->assertJsonMissingPath('data');
        $this->getJson('/api/customers/special-orders')
            ->assertOk()
            ->assertJsonCount(0, 'data.special_orders');
    }

    public function test_a_guest_gets_401(): void
    {
        [, $customer] = $this->createCustomer('guest-target@example.com');
        $order = $this->request($customer);

        $this->getJson('/api/customers/special-orders')->assertUnauthorized();
        $this->getJson("/api/customers/special-orders/{$order->id}")->assertUnauthorized();
    }

    public function test_the_customer_sees_pending_before_the_decision_then_the_stage_and_the_agreed_price(): void
    {
        [$user, $customer] = $this->createCustomer('statuses@example.com');
        $awaitingQuote = $this->request($customer, ['status' => 'awaiting_quote']);
        $awaitingCustomer = $this->request($customer, ['status' => 'awaiting_customer']);
        $accepted = $this->request($customer, ['status' => 'processing', 'agreed_price' => 380, 'decided_at' => now()]);
        $shipped = $this->request($customer, ['status' => 'shipped', 'agreed_price' => 1250.5, 'decided_at' => now()]);
        $rejected = $this->request($customer, ['status' => 'rejected', 'decided_at' => now(), 'decision_reason' => 'Out of stock']);
        $closed = $this->request($customer, ['status' => 'closed', 'decided_at' => now()]);
        $this->signInPortal($user);

        $expected = [
            [$awaitingQuote, 'pending', null],
            [$awaitingCustomer, 'pending', null],
            [$accepted, 'processing', 380],
            [$shipped, 'shipped', 1250.5],
            [$rejected, 'rejected', null],
            [$closed, 'closed', null],
        ];
        foreach ($expected as [$order, $status, $price]) {
            $this->getJson("/api/customers/special-orders/{$order->id}")
                ->assertOk()
                ->assertJsonPath('data.special_order.customer_status', $status)
                ->assertJsonPath('data.special_order.agreed_price', $price);
        }
    }

    /** The internal stage stays with the admin: the customer reads only `customer_status`. */
    public function test_the_customer_never_sees_the_internal_stage(): void
    {
        [$user, $customer] = $this->createCustomer('no-stage@example.com');
        $order = $this->request($customer, ['status' => 'awaiting_quote']);
        $this->signInPortal($user);

        $this->getJson('/api/customers/special-orders')
            ->assertOk()
            ->assertJsonPath('data.special_orders.0.customer_status', 'pending')
            ->assertJsonMissingPath('data.special_orders.0.status');
        $this->getJson("/api/customers/special-orders/{$order->id}")
            ->assertOk()
            ->assertJsonMissingPath('data.special_order.status');

        $picker = collect($this->getJson('/api/customers/support-conversations/linkables')
            ->assertOk()
            ->json('data.special_orders'))->keyBy('id');
        $this->assertSame('pending', $picker[$order->id]['customer_status'] ?? null);
        $this->assertArrayNotHasKey('status', $picker[$order->id]);
    }

    /** Owner, 12 Dec 2026 (69): a rejected request shows the admin's reason in «طلباتي», when there is one. */
    public function test_the_customer_sees_the_rejection_reason_and_no_other_note(): void
    {
        [$user, $customer] = $this->createCustomer('reasons@example.com');
        $withReason = $this->request($customer, ['status' => 'rejected', 'decided_at' => now(), 'decision_reason' => 'We do not blow glass this large yet']);
        $withoutReason = $this->request($customer, ['status' => 'rejected', 'decided_at' => now()]);
        $closed = $this->request($customer, ['status' => 'closed', 'decided_at' => now(), 'decision_reason' => 'Internal: the customer stopped answering']);
        $cancelled = $this->request($customer, [
            'status' => 'cancelled', 'agreed_price' => 300, 'decided_at' => now()->subDay(),
            'cancelled_at' => now(), 'cancellation_reason' => 'Internal: supplier issue', 'reply' => 'Internal reply',
        ]);
        $this->signInPortal($user);

        $expected = [[$withReason, 'We do not blow glass this large yet'], [$withoutReason, null], [$closed, null], [$cancelled, null]];
        foreach ($expected as [$order, $reason]) {
            $response = $this->getJson("/api/customers/special-orders/{$order->id}")
                ->assertOk()
                ->assertJsonPath('data.special_order.rejection_reason', $reason);
            $this->assertArrayHasKey('rejection_reason', $response->json('data.special_order'));
            foreach (['decision', 'decision_reason', 'cancellation', 'reply'] as $staffOnly) {
                $response->assertJsonMissingPath("data.special_order.{$staffOnly}");
            }
            $this->assertStringNotContainsString('Internal', $response->getContent());
        }

        $this->getJson('/api/customers/special-orders')
            ->assertOk()
            ->assertJsonPath('data.special_orders.3.id', $withReason->id)
            ->assertJsonPath('data.special_orders.3.rejection_reason', 'We do not blow glass this large yet');
    }

    /** @param array<string, mixed> $attributes */
    private function request(Customer $customer, array $attributes = []): SpecialOrder
    {
        $order = SpecialOrder::query()->create([
            'customer_id' => $customer->id,
            'type' => SpecialOrder::TYPE_CUSTOM,
            'pudget' => 450,
            'status' => 'new',
            'is_read' => false,
            ...array_diff_key($attributes, ['created_at' => true]),
        ]);
        if (isset($attributes['created_at'])) {
            $order->forceFill(['created_at' => $attributes['created_at']])->save();
        }
        $order->lines()->create([
            'position' => 1,
            'product_id' => null,
            'product_name' => null,
            'quantity' => 1,
            'description' => 'Inlaid jewelry box',
        ]);

        return $order;
    }
}
