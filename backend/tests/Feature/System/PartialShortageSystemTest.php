<?php

namespace Tests\Feature\System;

use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderItemAllocation;
use App\Models\OrderItemAllocationEvent;
use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\HandsOverOrderPieces;
use Tests\TestCase;

/** «ناقص 1 من 2»: the good pieces go on, and only the missing ones wait for another source (ADR 0064). */
class PartialShortageSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use HandsOverOrderPieces;
    use RefreshDatabase;

    public function test_the_good_pieces_go_on_and_only_the_missing_ones_become_a_shortage(): void
    {
        $this->travelTo('2026-12-27 09:00:00');
        $piece = $this->orderOf(3);
        $this->travelTo('2026-12-28 09:00:00');

        $this->branchDoes('shortage', $piece, ['quantity' => 1, 'note' => 'مكسورة', 'idempotency_key' => 'first'])->assertOk()
            ->assertJsonPath('data.task.id', $piece->id)
            ->assertJsonPath('data.task.status', 'reserved')
            ->assertJsonPath('data.task.quantity', 2);

        $this->assertSame([['reserved', 2], ['shortage', 1]], $this->rows());
        [$good, $missing] = OrderItemAllocation::query()->orderBy('id')->get()->all();
        $this->assertNull($good->shortage_reported_at);
        $this->assertSame(['مكسورة', $this->branchManager->id, '2026-12-28 09:00:00'], [
            $missing->shortage_note, $missing->shortage_reported_by_user_id, $missing->shortage_reported_at->toDateTimeString(),
        ]);
        // Four can be sold, and the missing one is held until somebody finds it or writes it off (OwnShortageFollowUpSystemTest).
        $this->assertSame([5, 1], $this->stockAt($this->branch));

        // The good pieces reach the online store, and the order still waits for the missing one.
        $this->branchDoes('handoff', $good)->assertOk();
        $this->onlineDoes('receive', $good)->assertOk();
        $order = $this->openedOrder();
        $this->assertFalse($order['can_ship']);
        $this->assertSame([['received', 2], ['shortage', 1]], array_map(fn (array $row): array => [$row['status'], $row['quantity']], $order['items'][0]['allocations']));
        $this->assertSame(['placed', 'handed_off', 'received', 'shortage'], array_column($order['journey'], 'step'));

        // The day's log still says that three pieces left with the order, on the day it was placed.
        $log = fn (string $date): int => (int) collect($this->signInPortal($this->branchManager)->getJson('/api/store-manager/daily-log?date='.$date)->assertOk()->json('data.movements'))
            ->where('type', 'online_order')->sum('quantity_delta');
        $this->assertSame([-3, 0], [$log('2026-12-27'), $log('2026-12-28')]);
    }

    public function test_the_same_press_twice_reports_one_piece_and_another_press_one_more(): void
    {
        $piece = $this->orderOf(3);
        foreach (['first', 'first', 'second'] as $key) {
            $this->branchDoes('shortage', $piece, ['quantity' => 1, 'idempotency_key' => $key])->assertOk();
        }

        $this->assertSame([['reserved', 1], ['shortage', 1], ['shortage', 1]], $this->rows());
        $this->assertSame([1, 1], OrderItemAllocationEvent::query()->where('event_type', 'shortage')->pluck('quantity')->all());
    }

    /** The page of a colleague still shows three: the same missing piece would be counted twice. */
    public function test_a_report_from_a_page_that_shows_another_number_is_told(): void
    {
        $piece = $this->orderOf(3);
        $report = fn (string $key, int $outOf): TestResponse => $this->branchDoes('shortage', $piece, ['quantity' => 1, 'out_of' => $outOf, 'idempotency_key' => $key]);
        $report('first', 3)->assertOk();
        $report('first', 3)->assertOk();
        $report('second', 3)->assertStatus(409)->assertJsonPath('error_code', 'handover.already_reported');
        $this->assertSame([['reserved', 2], ['shortage', 1]], $this->rows());

        // After a look at the new number it is really one more.
        $report('second', 2)->assertOk();
        $this->assertSame([['reserved', 1], ['shortage', 1], ['shortage', 1]], $this->rows());
    }

    public function test_all_pieces_missing_is_the_whole_task_as_before(): void
    {
        $piece = $this->orderOf(2);
        $this->branchDoes('shortage', $piece, ['quantity' => 2, 'idempotency_key' => 'all'])->assertOk()->assertJsonPath('data.task.status', 'shortage');
        $this->assertSame([['shortage', 2]], $this->rows());

        // A press without a number is the button of a single piece.
        $this->branchDoes('shortage', $piece)->assertOk()->assertJsonPath('data.task.status', 'shortage');
        $this->assertSame([['shortage', 2]], $this->rows());
    }

    public function test_a_wrong_number_changes_nothing(): void
    {
        $piece = $this->orderOf(2);
        foreach ([0, 3, 'two'] as $quantity) {
            $this->branchDoes('shortage', $piece, ['quantity' => $quantity, 'idempotency_key' => 'k'])->assertStatus(422)->assertJsonValidationErrors('quantity');
        }
        $this->branchDoes('shortage', $piece, ['quantity' => 1])->assertStatus(422)->assertJsonValidationErrors('idempotency_key');
        $this->branchDoes('handoff', $piece)->assertOk();
        $this->branchDoes('shortage', $piece, ['quantity' => 1, 'idempotency_key' => 'k'])->assertStatus(409);

        $this->assertSame([['in_transit', 2]], $this->rows());
    }

    public function test_another_source_sends_only_the_missing_piece(): void
    {
        $piece = $this->orderOf(3);
        [$neighbour, , $other] = $this->createStoreManagerWithStore('neighbour@example.com', 'الصالحية');
        StoreStockBalance::query()->create(['product_id' => $this->product->id, 'store_id' => $other->id, 'quantity' => 1]);
        OnlineSourcePreference::query()->create(['store_id' => $other->id, 'enabled' => true]);
        OnlineProductSourcePreference::query()->create(['product_id' => $this->product->id, 'store_id' => $other->id, 'visible' => true]);
        $this->branchDoes('shortage', $piece, ['quantity' => 1, 'idempotency_key' => 'k'])->assertOk();
        $missing = OrderItemAllocation::query()->latest('id')->first();

        // The place that is short is no source, although its books say four.
        $this->assertSame([$other->id], array_column($this->openedOrder()['items'][0]['allocations'][1]['alternatives'], 'store_id'));
        $this->onlineDoes('replace', $missing, ['source_store_id' => $this->branch->id])->assertStatus(422);
        $this->onlineDoes('replace', $missing, ['source_store_id' => $other->id])->assertOk()->assertJsonPath('data.allocation.quantity', 1);

        $this->assertSame([['reserved', 2], ['replaced', 1], ['reserved', 1]], $this->rows());
        $this->assertSame([0, 0], $this->stockAt($other));
        $this->signInPortal($neighbour)->postJson('/api/store-manager/order-fulfillment-tasks/'.OrderItemAllocation::query()->latest('id')->value('id').'/handoff')->assertOk();
        $this->branchDoes('handoff', $piece)->assertOk();
        foreach (OrderItemAllocation::query()->where('fulfillment_status', 'in_transit')->get() as $coming) {
            $this->onlineDoes('receive', $coming)->assertOk();
        }
        $this->assertTrue($this->openedOrder()['can_ship']);
    }

    public function test_a_cancelled_order_gives_the_warehouses_grant_back_only_for_the_good_pieces(): void
    {
        $piece = $this->orderOf(3, fromWarehouse: true);

        $this->warehouseDoes('shortage', $piece, ['quantity' => 1, 'idempotency_key' => 'k'])->assertOk();

        $this->assertSame(3, (int) OnlineWarehouseAllowance::query()->sole()->consumed_quantity);
        $this->signInPortal($this->onlineManager)->postJson("/api/online-manager/orders/{$this->order->id}/cancel")->assertOk();
        $this->assertSame([['cancelled_at_source', 2], ['cancelled_shortage', 1]], $this->rows());
        $this->assertSame([7, 1], $this->stockAt($this->warehouse));
        $this->assertSame(1, (int) OnlineWarehouseAllowance::query()->sole()->consumed_quantity);
    }
}
