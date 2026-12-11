<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #260: the admin moves a custom order or wholesale request through its stages.
 * Follow-up stages before the decision; accept at an agreed price, reject or close;
 * then «قيد التجهيز» → «تم الشحن» → «تم التسليم» one step at a time, or «ملغي».
 * A refused move answers 409 with a `code` the board turns into its own text.
 */
class SpecialRequestTransitionsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private User $admin;

    private ?int $customerId = null;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->createAdmin();
        $this->signInPortal($this->admin);
    }

    private function order(string $status = 'new', array $fields = []): SpecialOrder
    {
        $this->customerId ??= $this->createCustomer('stages-customer@example.com')[1]->id;

        return SpecialOrder::query()->create($fields + [
            'customer_id' => $this->customerId,
            'pudget' => 300,
            'description' => 'Inlaid box',
            'status' => $status,
            'is_read' => true,
        ]);
    }

    private function accepted(string $status = 'processing'): SpecialOrder
    {
        return $this->order($status, ['agreed_price' => 450, 'decided_at' => now()->subDay(), 'decided_by' => $this->admin->id]);
    }

    private function assertRefused(TestResponse $response, string $code): void
    {
        $response->assertStatus(409)->assertJsonPath('code', $code);
    }

    public function test_the_admin_moves_a_request_between_the_follow_up_stages(): void
    {
        $order = $this->order();
        $url = "/api/admin/special-requests/{$order->id}/status";

        // One step at a time on the card, and the request page's picker may set any of them.
        foreach (['in_progress', 'replied', 'awaiting_quote', 'awaiting_customer', 'awaiting_quote', 'new'] as $status) {
            $this->patchJson($url, ['status' => $status])
                ->assertOk()
                ->assertJsonPath('data.request.status', $status)
                ->assertJsonPath('data.request.customer_status', 'pending')
                ->assertJsonPath('data.request.decision', null);
        }

        // The follow-up route sets follow-up stages only.
        foreach (['processing', 'completed', 'rejected', 'closed', 'cancelled', 'bogus', ''] as $status) {
            $this->patchJson($url, ['status' => $status])->assertStatus(422)->assertJsonValidationErrors('status');
        }
        $this->assertSame('new', $order->fresh()->status);
    }

    public function test_accepting_needs_an_agreed_price_above_zero_and_records_the_decision(): void
    {
        $order = $this->order('awaiting_customer');
        $url = "/api/admin/special-requests/{$order->id}/accept";

        foreach ([[], ['price' => null], ['price' => 0], ['price' => -5], ['price' => 'abc'], ['price' => 12.345]] as $body) {
            $this->postJson($url, $body)->assertStatus(422)->assertJsonValidationErrors('price');
        }
        $this->assertSame('awaiting_customer', $order->fresh()->status);
        $this->assertNull($order->fresh()->decided_at);

        $this->postJson($url, ['price' => 520.5])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'processing')
            ->assertJsonPath('data.request.customer_status', 'processing')
            ->assertJsonPath('data.request.agreed_price', 520.5)
            ->assertJsonPath('data.request.decision.kind', 'accepted')
            ->assertJsonPath('data.request.decision.price', 520.5)
            ->assertJsonPath('data.request.decision.by', 'Admin User');

        $stored = $order->fresh();
        $this->assertSame('processing', $stored->status);
        $this->assertSame($this->admin->id, $stored->decided_by);
        $this->assertNotNull($stored->decided_at);
        $this->assertEquals(520.5, (float) $stored->agreed_price);
    }

    public function test_any_follow_up_stage_can_be_accepted_rejected_or_closed(): void
    {
        foreach (['new', 'in_progress', 'replied', 'awaiting_quote', 'awaiting_customer'] as $status) {
            $this->postJson("/api/admin/special-requests/{$this->order($status)->id}/accept", ['price' => 100])
                ->assertOk()->assertJsonPath('data.request.status', 'processing');
            $this->postJson("/api/admin/special-requests/{$this->order($status)->id}/reject")
                ->assertOk()->assertJsonPath('data.request.status', 'rejected');
            $this->postJson("/api/admin/special-requests/{$this->order($status)->id}/close")
                ->assertOk()->assertJsonPath('data.request.status', 'closed');
        }
    }

    public function test_rejecting_records_who_when_and_the_optional_reason(): void
    {
        $withReason = $this->order('awaiting_quote');
        $this->postJson("/api/admin/special-requests/{$withReason->id}/reject", ['reason' => '  Not something we make  '])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'rejected')
            ->assertJsonPath('data.request.customer_status', 'rejected')
            ->assertJsonPath('data.request.decision.kind', 'rejected')
            ->assertJsonPath('data.request.decision.reason', 'Not something we make')
            ->assertJsonPath('data.request.decision.price', null)
            ->assertJsonPath('data.request.decision.by', 'Admin User');
        $this->assertNotNull($withReason->fresh()->decided_at);
        $this->assertSame($this->admin->id, $withReason->fresh()->decided_by);

        $this->postJson("/api/admin/special-requests/{$this->order()->id}/reject", ['reason' => ''])
            ->assertOk()
            ->assertJsonPath('data.request.decision.reason', null);
        $this->postJson("/api/admin/special-requests/{$this->order()->id}/reject", ['reason' => str_repeat('x', 301)])
            ->assertStatus(422)->assertJsonValidationErrors('reason');
    }

    public function test_closing_is_its_own_end_with_an_optional_note(): void
    {
        $order = $this->order('replied');
        $this->postJson("/api/admin/special-requests/{$order->id}/close", ['note' => 'The customer chose not to go on'])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'closed')
            ->assertJsonPath('data.request.customer_status', 'closed')
            ->assertJsonPath('data.request.decision.kind', 'closed')
            ->assertJsonPath('data.request.decision.reason', 'The customer chose not to go on')
            ->assertJsonPath('data.request.decision.by', 'Admin User');
        $this->assertNotNull($order->fresh()->decided_at);
        $this->assertSame($this->admin->id, $order->fresh()->decided_by);

        $this->postJson("/api/admin/special-requests/{$this->order()->id}/close")
            ->assertOk()
            ->assertJsonPath('data.request.decision.reason', null);
    }

    public function test_a_decided_request_takes_no_follow_up_stage_or_second_decision(): void
    {
        foreach (['processing', 'shipped', 'completed', 'cancelled', 'rejected', 'closed'] as $status) {
            $order = in_array($status, ['rejected', 'closed'], true) ? $this->order($status) : $this->accepted($status);
            $base = "/api/admin/special-requests/{$order->id}";

            $this->assertRefused($this->patchJson("{$base}/status", ['status' => 'replied']), 'request_decided');
            $this->assertRefused($this->postJson("{$base}/accept", ['price' => 10]), 'request_decided');
            $this->assertRefused($this->postJson("{$base}/reject"), 'request_decided');
            $this->assertRefused($this->postJson("{$base}/close"), 'request_decided');
            $this->assertSame($status, $order->fresh()->status);
        }
    }

    public function test_an_accepted_request_steps_through_execution_without_skipping(): void
    {
        $order = $this->accepted();
        $base = "/api/admin/special-requests/{$order->id}";

        // «قيد التجهيز» cannot jump to «تم التسليم».
        $this->assertRefused($this->postJson("{$base}/advance", ['status' => 'completed', 'amount' => 450]), 'stage_skipped');

        $this->postJson("{$base}/advance", ['status' => 'shipped'])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'shipped')
            ->assertJsonPath('data.request.customer_status', 'shipped')
            ->assertJsonPath('data.request.decision.kind', 'accepted')
            ->assertJsonPath('data.request.decision.price', 450);
        // A second «تم الشحن» (a double click, another tab) is refused, not repeated.
        $this->assertRefused($this->postJson("{$base}/advance", ['status' => 'shipped']), 'stage_skipped');

        $this->postJson("{$base}/advance", ['status' => 'completed', 'amount' => 450])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'completed')
            ->assertJsonPath('data.request.customer_status', 'completed');

        // Delivered is the end: no further step, no cancel, no return.
        $this->assertRefused($this->postJson("{$base}/advance", ['status' => 'completed', 'amount' => 450]), 'request_not_in_execution');
        $this->assertRefused($this->postJson("{$base}/cancel"), 'request_not_in_execution');
        $this->postJson("{$base}/advance", ['status' => 'returned'])->assertStatus(422)->assertJsonValidationErrors('status');
        $this->assertSame('completed', $order->fresh()->status);
        // The acceptance record stays as it was.
        $this->assertSame($this->admin->id, $order->fresh()->decided_by);
        $this->assertEquals(450, (float) $order->fresh()->agreed_price);
    }

    public function test_a_request_before_acceptance_has_no_execution_step(): void
    {
        foreach (['new', 'awaiting_customer', 'rejected', 'closed'] as $status) {
            $order = $this->order($status);
            $this->assertRefused($this->postJson("/api/admin/special-requests/{$order->id}/advance", ['status' => 'shipped']), 'request_not_in_execution');
            $this->assertRefused($this->postJson("/api/admin/special-requests/{$order->id}/cancel"), 'request_not_in_execution');
            $this->assertSame($status, $order->fresh()->status);
        }
    }

    public function test_the_admin_cancels_an_accepted_request_before_delivery(): void
    {
        foreach (['processing', 'shipped'] as $status) {
            $order = $this->accepted($status);
            $this->postJson("/api/admin/special-requests/{$order->id}/cancel", ['reason' => 'The customer moved abroad'])
                ->assertOk()
                ->assertJsonPath('data.request.status', 'cancelled')
                ->assertJsonPath('data.request.customer_status', 'cancelled')
                // Still the accepted decision: the price and who accepted it stay for the log.
                ->assertJsonPath('data.request.decision.kind', 'accepted')
                ->assertJsonPath('data.request.decision.price', 450)
                ->assertJsonPath('data.request.cancellation.reason', 'The customer moved abroad')
                ->assertJsonPath('data.request.cancellation.by', 'Admin User');

            $stored = $order->fresh();
            $this->assertNotNull($stored->cancelled_at);
            $this->assertSame($this->admin->id, $stored->cancelled_by);
            $this->assertSame($this->admin->id, $stored->decided_by);

            $this->assertRefused($this->postJson("/api/admin/special-requests/{$order->id}/cancel"), 'request_not_in_execution');
            $this->assertRefused($this->postJson("/api/admin/special-requests/{$order->id}/advance", ['status' => 'completed', 'amount' => 450]), 'request_not_in_execution');
        }

        $this->getJson("/api/admin/special-requests/{$this->accepted()->id}")
            ->assertOk()
            ->assertJsonPath('data.request.cancellation', null);
    }

    /** Moving a request reads it, as in the prototype: the card loses its unread dot. */
    public function test_a_follow_up_move_or_decision_marks_the_request_read(): void
    {
        $moves = [
            ['patch', 'status', ['status' => 'replied']],
            ['post', 'accept', ['price' => 80]],
            ['post', 'reject', []],
            ['post', 'close', []],
        ];
        foreach ($moves as [$method, $action, $body]) {
            $order = $this->order('new', ['is_read' => false]);
            $this->json($method, "/api/admin/special-requests/{$order->id}/{$action}", $body)
                ->assertOk()
                ->assertJsonPath('data.request.unread', false);
        }
    }

    public function test_a_visitor_gets_401_on_every_move(): void
    {
        $order = $this->order();
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        auth()->forgetGuards();

        foreach ([['patch', 'status', ['status' => 'replied']], ['post', 'accept', ['price' => 100]], ['post', 'reject', []],
            ['post', 'close', []], ['post', 'advance', ['status' => 'shipped']], ['post', 'cancel', []]] as [$method, $action, $body]) {
            $this->json($method, "/api/admin/special-requests/{$order->id}/{$action}", $body)->assertUnauthorized();
        }
        $this->assertSame('new', $order->fresh()->status);
    }

    public function test_only_the_admin_moves_a_request(): void
    {
        $open = $this->order();
        $executing = $this->accepted();
        [$branchManager] = $this->createStoreManagerWithStore('branch-stages@example.com');
        $routes = [
            ['patch', "/api/admin/special-requests/{$open->id}/status", ['status' => 'replied']],
            ['post', "/api/admin/special-requests/{$open->id}/accept", ['price' => 100]],
            ['post', "/api/admin/special-requests/{$open->id}/reject", []],
            ['post', "/api/admin/special-requests/{$open->id}/close", []],
            ['post', "/api/admin/special-requests/{$executing->id}/advance", ['status' => 'shipped']],
            ['post', "/api/admin/special-requests/{$executing->id}/cancel", []],
        ];

        foreach ([$this->createOnlineManager(), $branchManager] as $staff) {
            $this->signInPortal($staff);
            foreach ($routes as [$method, $url, $body]) {
                $this->json($method, $url, $body)->assertForbidden();
            }
        }

        $this->assertSame('new', $open->fresh()->status);
        $this->assertNull($open->fresh()->decided_at);
        $this->assertSame('processing', $executing->fresh()->status);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-stages@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}
