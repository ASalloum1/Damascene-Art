<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * Each tracking stage carries the date the order reached it (#253): never the
 * order's last update, and no date for a stage the server has no record of.
 */
class OrderStageDatesTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const PLACED = '2026-12-01 09:00:00';

    private const PROCESSING = '2026-12-02 10:00:00';

    private const SHIPPED = '2026-12-04 11:00:00';

    private const DELIVERED = '2026-12-07 12:00:00';

    public function test_an_admin_cannot_manually_start_preparation_even_on_an_order_without_allocations(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $order = $this->placeOrder($customer);
        $this->signInPortal($this->createAdmin())
            ->postJson('/api/admin/orders/'.$order->id.'/status', ['status' => 'processing'])
            ->assertConflict();

        $this->signInPortal($customerUser);
        $this->assertSame('upcoming', $this->trackingSteps($order)[1]['state']);
    }

    public function test_each_reached_stage_shows_the_date_the_order_reached_it(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $order = $this->orderInPreparation($customer);
        $admin = $this->createAdmin();

        $this->travelTo(CarbonImmutable::parse(self::SHIPPED));
        $order->update(['status' => 'shipped']);
        $this->moveOrder($admin, $order, 'completed', self::DELIVERED);
        // A later change to the order must not move any stage's date.
        $this->travelTo(CarbonImmutable::parse('2026-12-09 08:00:00'));
        $order->refresh()->forceFill(['note' => 'Left with the neighbour'])->save();

        $this->signInPortal($customerUser);

        $this->assertStageDates($this->trackingSteps($order), [
            'new' => self::PLACED,
            'processing' => self::PROCESSING,
            'shipped' => self::SHIPPED,
            'completed' => self::DELIVERED,
        ]);
    }

    public function test_the_order_list_and_the_order_carry_the_same_stage_dates(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $order = $this->orderInPreparation($customer);

        $this->signInPortal($customerUser);

        $expected = [
            'new' => self::PLACED,
            'processing' => self::PROCESSING,
            'shipped' => null,
            'completed' => null,
        ];
        $listed = collect($this->getJson('/api/customers/orders')->assertOk()->json('data.orders'))
            ->firstWhere('id', $order->id);
        $this->assertStageDates($listed['tracking_steps'], $expected);
        $this->assertStageDates(
            $this->getJson('/api/customers/orders/'.$order->id)->assertOk()->json('data.order.tracking_steps'),
            $expected,
        );
    }

    public function test_a_skipped_stage_and_the_upcoming_stages_have_no_date(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $order = $this->placeOrder($customer);
        // Historical order without a recorded preparation stage.
        $this->travelTo(CarbonImmutable::parse(self::SHIPPED));
        $order->update(['status' => 'shipped']);

        $this->signInPortal($customerUser);

        $steps = $this->trackingSteps($order);
        $this->assertStageDates($steps, [
            'new' => self::PLACED,
            'processing' => null,
            'shipped' => self::SHIPPED,
            'completed' => null,
        ]);
        $this->assertSame('completed', $steps[1]['state']);
        $this->assertSame('upcoming', $steps[3]['state']);
    }

    public function test_a_cancelled_order_dates_its_cancellation(): void
    {
        [$customerUser, $customer] = $this->createCustomer();
        $order = $this->placeOrder($customer);
        $admin = $this->createAdmin();
        $cancelledAt = '2026-12-03 15:30:00';

        $this->moveOrder($admin, $order, 'cancelled', $cancelledAt);

        $this->signInPortal($customerUser);

        $steps = collect($this->trackingSteps($order))->keyBy('key');
        $this->assertSame('current', $steps['cancelled']['state']);
        $this->assertSameMoment($cancelledAt, $steps['cancelled']['date']);
        $this->assertNull($steps['shipped']['date']);
    }

    private function placeOrder(Customer $customer): Cart
    {
        $this->travelTo(CarbonImmutable::parse(self::PLACED));

        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'new',
            'placed_at' => now(),
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
        ]);
        $cart->forceFill(['order_number' => 'ORD-STAGES-'.$cart->id])->save();

        return $cart;
    }

    private function orderInPreparation(Customer $customer): Cart
    {
        $order = $this->placeOrder($customer);
        $this->travelTo(CarbonImmutable::parse(self::PROCESSING));
        $order->update(['status' => 'processing']);

        return $order;
    }

    private function moveOrder(User $admin, Cart $order, string $status, string $at): void
    {
        $this->travelTo(CarbonImmutable::parse($at));
        $this->signInPortal($admin)
            ->postJson('/api/admin/orders/'.$order->id.'/status', ['status' => $status])
            ->assertOk();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function trackingSteps(Cart $order): array
    {
        return $this->getJson('/api/customers/orders/'.$order->id.'/tracking')
            ->assertOk()
            ->json('data.order.tracking_steps');
    }

    /**
     * @param  array<int, array<string, mixed>>  $steps
     * @param  array<string, string|null>  $expected
     */
    private function assertStageDates(array $steps, array $expected): void
    {
        $byKey = collect($steps)->keyBy('key');

        foreach ($expected as $key => $date) {
            $this->assertTrue($byKey->has($key), "Missing stage {$key}.");
            if ($date === null) {
                $this->assertNull($byKey[$key]['date'], "Stage {$key} should have no date.");
            } else {
                $this->assertSameMoment($date, $byKey[$key]['date'], "Stage {$key}");
            }
        }
    }

    private function assertSameMoment(string $expected, ?string $actual, string $message = ''): void
    {
        $this->assertNotNull($actual, trim($message.' has no date.'));
        $this->assertTrue(
            CarbonImmutable::parse($expected)->equalTo(CarbonImmutable::parse($actual)),
            trim($message." expected {$expected}, got {$actual}."),
        );
    }
}
