<?php

namespace Tests\Feature\System;

use App\Events\FulfillmentStatusChanged;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderItemAllocation;
use App\Models\SystemNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\HandsOverOrderPieces;
use Tests\TestCase;

/** «تراجع عن التسليم»: a place takes its hand-over back until the online store has confirmed the receipt (ADR 0064). */
class UndoHandoverSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use HandsOverOrderPieces;
    use RefreshDatabase;

    public function test_the_branch_takes_its_hand_over_back_and_hands_over_again(): void
    {
        $piece = $this->orderOf(2);
        $this->travelTo('2026-12-27 09:00:00');
        $this->branchDoes('handoff', $piece)->assertOk();
        $this->travelTo('2026-12-27 09:05:00');

        $this->branchDoes('undo-handoff', $piece)->assertOk()
            ->assertJsonPath('data.task.status', 'reserved')
            ->assertJsonPath('data.task.handed_off_at', null);
        $this->branchDoes('undo-handoff', $piece)->assertOk()->assertJsonPath('data.task.status', 'reserved');

        $this->assertSame([['reserved', 2]], $this->rows());
        $this->assertSame([4, 0], $this->stockAt($this->branch));
        $this->assertSame(['new', 'DA-1042'], [$this->order->fresh()->status, $this->order->fresh()->order_number]);
        $this->assertSame(0, SystemNotification::query()->count());

        $this->travelTo('2026-12-27 10:00:00');
        $this->branchDoes('handoff', $piece)->assertOk()->assertJsonPath('data.task.status', 'in_transit');
        $this->onlineDoes('receive', $piece)->assertOk()->assertJsonPath('data.allocation.status', 'received');

        $steps = collect($this->openedOrder()['journey'])->where('step', '!=', 'placed')->values();
        $this->assertSame(['handed_off', 'handoff_undone', 'handed_off', 'received'], $steps->pluck('step')->all());
        $this->assertSame(['09:00', '09:05', '10:00', '10:00'], $steps->map(fn (array $step): string => substr($step['at'], 11, 5))->all());
        $this->assertSame(
            [$this->branchManager->id, $this->branchManager->id, $this->branchManager->id, $this->onlineManager->id],
            $steps->pluck('by.id')->all(),
        );
        $this->assertSame([2, 2, 2, 2], $steps->pluck('quantity')->all());
        $this->assertSame(['الحميدية'], $steps->pluck('place')->unique()->values()->all());
    }

    public function test_after_the_receipt_there_is_no_way_back_and_the_answer_says_why(): void
    {
        $piece = $this->orderOf(1);
        $this->branchDoes('handoff', $piece)->assertOk();
        $this->onlineDoes('receive', $piece)->assertOk();

        $this->branchDoes('undo-handoff', $piece)->assertStatus(409)->assertJsonPath('error_code', 'handover.already_received');

        $this->assertSame([['received', 1]], $this->rows());
        $this->assertNotNull($piece->fresh()->handed_off_at);
    }

    /** «Received already» would be a lie about pieces that never left. */
    public function test_what_was_never_handed_over_has_nothing_to_take_back(): void
    {
        $piece = $this->orderOf(1);
        $this->branchDoes('shortage', $piece)->assertOk();

        $this->branchDoes('undo-handoff', $piece)->assertStatus(409)->assertJsonMissingPath('error_code');
        $this->assertSame([['shortage', 1]], $this->rows());
    }

    public function test_the_online_store_cannot_receive_what_was_taken_back(): void
    {
        $piece = $this->orderOf(1);
        $this->branchDoes('handoff', $piece)->assertOk();
        $this->branchDoes('undo-handoff', $piece)->assertOk();

        $this->onlineDoes('receive', $piece)->assertStatus(409)->assertJsonPath('error_code', 'handover.taken_back');

        $this->assertSame([['reserved', 1]], $this->rows());
        $this->assertSame('new', $this->order->fresh()->status);
    }

    public function test_only_the_place_that_handed_over_can_take_it_back(): void
    {
        $piece = $this->orderOf(1);
        $this->branchDoes('handoff', $piece)->assertOk();
        [$neighbour] = $this->createStoreManagerWithStore('neighbour@example.com', 'الصالحية');

        $this->signInPortal($neighbour)->postJson("/api/store-manager/order-fulfillment-tasks/{$piece->id}/undo-handoff")->assertNotFound();
        $this->signInPortal($this->onlineManager)->postJson("/api/store-manager/order-fulfillment-tasks/{$piece->id}/undo-handoff")->assertForbidden();
        $this->warehouseDoes('undo-handoff', $piece)->assertNotFound();

        $this->assertSame([['in_transit', 1]], $this->rows());
    }

    public function test_the_admin_takes_the_warehouses_hand_over_back(): void
    {
        $piece = $this->orderOf(1, fromWarehouse: true);
        $this->warehouseDoes('handoff', $piece)->assertOk();
        $this->branchDoes('undo-handoff', $piece)->assertNotFound();

        $this->warehouseDoes('undo-handoff', $piece)->assertOk()->assertJsonPath('data.task.status', 'reserved');

        $this->assertSame([4, 0], $this->stockAt($this->warehouse));
        $this->assertSame(1, (int) OnlineWarehouseAllowance::query()->sole()->consumed_quantity);
    }

    /** The pieces never left the place, so a cancelled order gives them back where they stand, not to the online store. */
    public function test_taking_it_back_after_the_order_was_cancelled_returns_the_pieces_to_the_places_own_stock(): void
    {
        $piece = $this->orderOf(2, fromWarehouse: true);
        $this->warehouseDoes('handoff', $piece)->assertOk();
        $this->signInPortal($this->onlineManager)->postJson("/api/online-manager/orders/{$this->order->id}/cancel")->assertOk();
        $this->assertSame([['in_transit', 2]], $this->rows());

        foreach ([1, 2] as $_press) {
            $this->warehouseDoes('undo-handoff', $piece)->assertOk()
                ->assertJsonPath('data.task.status', 'cancelled_at_source')
                ->assertJsonPath('data.task.order_cancelled', true);
        }

        $this->assertSame([6, 0], $this->stockAt($this->warehouse));
        $this->assertSame([0, 0], $this->stockAt($this->online));
        $this->assertSame(0, (int) OnlineWarehouseAllowance::query()->sole()->consumed_quantity);
        $this->onlineDoes('receive', $piece)->assertStatus(409)->assertJsonPath('error_code', 'handover.taken_back');
        $this->assertSame([6, 0], $this->stockAt($this->warehouse));
    }

    public function test_an_undo_reloads_the_open_pages_and_a_refused_one_tells_nobody(): void
    {
        $piece = $this->orderOf(1);
        $this->branchDoes('handoff', $piece)->assertOk();
        Event::fake([FulfillmentStatusChanged::class]);

        $this->branchDoes('undo-handoff', $piece)->assertOk();
        Event::assertDispatchedTimes(FulfillmentStatusChanged::class, 1);

        OrderItemAllocation::query()->update(['fulfillment_status' => 'received']);
        $this->branchDoes('undo-handoff', $piece)->assertStatus(409);
        Event::assertDispatchedTimes(FulfillmentStatusChanged::class, 1);
    }

    /** The homes offer «تراجع» on the row just handed over for as long as its pieces are on the way. */
    public function test_the_homes_know_which_hand_overs_can_still_be_taken_back(): void
    {
        $piece = $this->orderOf(1);
        $home = fn (): array => $this->signInPortal($this->branchManager)->getJson('/api/store-manager/dashboard')->assertOk()->json('data.workbench');
        $this->assertSame([], $home()['handed_over']);
        $this->branchDoes('handoff', $piece)->assertOk();

        $this->assertSame([$piece->id], $home()['handed_over']);
        $this->assertSame([], $home()['tasks']);
        $this->assertSame([], $this->signInPortal($this->admin)->getJson('/api/admin/dashboard')->assertOk()->json('data.workbench.handed_over'));

        $this->onlineDoes('receive', $piece)->assertOk();
        $this->assertSame([], $home()['handed_over']);
    }
}
