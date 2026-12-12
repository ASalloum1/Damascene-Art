<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\SpecialOrder;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #245, prototype round 4: the follow-up stages before the decision move by themselves,
 * so the board has no stage picker. Each rule moves a request forward only.
 */
class AutomaticFollowUpStagesTest extends TestCase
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

    private function order(string $status, bool $read = false): SpecialOrder
    {
        $this->customerId ??= $this->createCustomer('auto-stage-customer@example.com')[1]->id;

        return SpecialOrder::query()->create([
            'customer_id' => $this->customerId,
            'pudget' => 300,
            'description' => 'Inlaid box',
            'status' => $status,
            'is_read' => $read,
        ]);
    }

    public function test_opening_a_new_request_moves_it_to_in_progress(): void
    {
        $order = $this->order('new');

        $this->patchJson("/api/admin/special-requests/{$order->id}/read", ['read' => true])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'in_progress')
            ->assertJsonPath('data.request.unread', false);
    }

    public function test_opening_a_request_past_new_keeps_its_stage(): void
    {
        foreach (['in_progress', 'replied', 'awaiting_quote', 'awaiting_customer', 'processing'] as $status) {
            $order = $this->order($status);

            $this->patchJson("/api/admin/special-requests/{$order->id}/read", ['read' => true])
                ->assertOk()
                ->assertJsonPath('data.request.status', $status);
        }
    }

    public function test_marking_a_new_request_unread_keeps_it_new(): void
    {
        $order = $this->order('new', read: true);

        $this->patchJson("/api/admin/special-requests/{$order->id}/read", ['read' => false])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'new')
            ->assertJsonPath('data.request.unread', true);
    }
}
