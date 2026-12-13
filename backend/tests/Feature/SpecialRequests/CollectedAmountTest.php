<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\SpecialOrder;
use App\Models\User;
use App\Support\SpecialOrderPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #263: the admin records the amount actually collected when moving an accepted
 * request to «تم التسليم». The board fills it with the agreed price; the admin may
 * change it. Stored with when and by whom; the log counts it by that date.
 */
class CollectedAmountTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->createAdmin();
        $this->signInPortal($this->admin);
    }

    private function shipped(): SpecialOrder
    {
        return SpecialOrder::query()->create([
            'customer_id' => $this->createCustomer('collected-'.uniqid().'@example.com')[1]->id,
            'pudget' => 300,
            'description' => 'Inlaid box',
            'status' => 'shipped',
            'is_read' => true,
            'agreed_price' => 450,
            'decided_at' => now()->subDays(3),
            'decided_by' => $this->admin->id,
        ]);
    }

    public function test_delivery_needs_a_collected_amount_above_zero_with_at_most_two_decimals(): void
    {
        $order = $this->shipped();
        $url = "/api/admin/special-requests/{$order->id}/advance";

        foreach ([[], ['amount' => null], ['amount' => 0], ['amount' => -10], ['amount' => 'abc'], ['amount' => 12.345], ['amount' => 1e11]] as $extra) {
            $this->postJson($url, ['status' => 'completed', ...$extra])
                ->assertStatus(422)
                ->assertJsonValidationErrors('amount');
        }

        $stored = $order->fresh();
        $this->assertSame('shipped', $stored->status);
        $this->assertNull($stored->collected_amount);
        $this->assertNull($stored->collected_at);
    }

    public function test_delivery_records_the_amount_who_collected_it_and_when(): void
    {
        $this->travelTo('2026-12-09 15:20:00');
        $order = $this->shipped();

        $this->postJson("/api/admin/special-requests/{$order->id}/advance", ['status' => 'completed', 'amount' => 420.5])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'completed')
            ->assertJsonPath('data.request.collection.amount', 420.5)
            ->assertJsonPath('data.request.collection.at', '2026-12-09T15:20:00.000000Z')
            ->assertJsonPath('data.request.collection.by', 'Admin User')
            // The agreed price stays as it was accepted.
            ->assertJsonPath('data.request.decision.price', 450);

        $stored = $order->fresh();
        $this->assertEquals(420.5, (float) $stored->collected_amount);
        $this->assertSame($this->admin->id, $stored->collected_by);
        $this->assertSame('2026-12-09 15:20:00', $stored->collected_at->format('Y-m-d H:i:s'));
    }

    public function test_the_shipping_step_ignores_an_amount_and_nothing_is_collected_before_delivery(): void
    {
        $order = $this->shipped();
        $order->forceFill(['status' => 'processing'])->save();

        $this->postJson("/api/admin/special-requests/{$order->id}/advance", ['status' => 'shipped', 'amount' => 99])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'shipped')
            ->assertJsonPath('data.request.collection', null);
        $this->assertNull($order->fresh()->collected_amount);
    }

    public function test_a_refused_delivery_records_no_amount(): void
    {
        $order = $this->shipped();
        $order->forceFill(['status' => 'processing'])->save();

        // «قيد التجهيز» cannot skip to «تم التسليم», even with a valid amount.
        $this->postJson("/api/admin/special-requests/{$order->id}/advance", ['status' => 'completed', 'amount' => 450])
            ->assertStatus(409)
            ->assertJsonPath('code', 'stage_skipped');
        $this->assertNull($order->fresh()->collected_amount);
        $this->assertNull($order->fresh()->collected_at);
    }

    public function test_the_customer_never_sees_the_collection(): void
    {
        $order = $this->shipped();
        $this->postJson("/api/admin/special-requests/{$order->id}/advance", ['status' => 'completed', 'amount' => 450])->assertOk();

        $this->assertArrayNotHasKey('collection', SpecialOrderPresenter::forCustomer($order->fresh()));
    }
}
