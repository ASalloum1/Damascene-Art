<?php

namespace Tests\Feature\System;

use App\Events\FulfillmentStatusChanged;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderItemAllocation;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\HandsOverOrderPieces;
use Tests\TestCase;

/** «وصل أقل»: what the online store counted goes on, and the rest is followed up as the shortage of a transfer (#71, ADR 0064). */
class ShortHandoverReceiptSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use HandsOverOrderPieces;
    use RefreshDatabase;

    public function test_the_counted_pieces_go_on_and_the_rest_is_a_transfer_that_is_short(): void
    {
        $this->travelTo('2026-12-27 08:00:00');
        $piece = $this->orderOf(3);
        $this->branchDoes('handoff', $piece)->assertOk();
        $this->travelTo('2026-12-27 12:00:00');

        $this->onlineDoes('receive', $piece, ['quantity' => 2])->assertOk()
            ->assertJsonPath('data.allocation.id', $piece->id)
            ->assertJsonPath('data.allocation.status', 'received')
            ->assertJsonPath('data.allocation.quantity', 2);

        $this->assertSame([['received', 2], ['shortage', 1]], $this->rows());
        $this->assertSame('processing', $this->order->fresh()->status);

        // The missing piece stays in the books of the branch, held, as with every transfer (ADR 0010): nobody can sell it.
        $this->assertSame([5, 1], $this->stockAt($this->branch));
        $this->assertSame([0, 0], $this->stockAt($this->online));
        $transfer = StockTransfer::query()->sole();
        $this->assertSame(
            [$this->branch->id, $this->online->id, $this->product->id, 'صندوق صدف', 3, 2, 1, 'shortage', '2026-12-27 08:00:00'],
            [$transfer->from_store_id, $transfer->to_store_id, $transfer->product_id, $transfer->product_name, $transfer->quantity,
                $transfer->received_quantity, $transfer->outstandingQuantity(), $transfer->status, $transfer->shipped_at->toDateTimeString()],
        );
        $seen = $this->signInPortal($this->branchManager)->getJson('/api/store-manager/transfers')->assertOk()->json('data.transfers.0');
        $this->assertSame(['DA-1042', 1], [$seen['order_number'], $seen['receivable_quantity']]);
        $this->assertSame([['shipped', 3, 'Store Manager'], ['receipt_for_order', 2, trim($this->onlineManager->first_name.' '.$this->onlineManager->last_name)]],
            array_map(fn (array $event): array => [$event['type'], $event['quantity'], $event['actor_name']], $seen['events']));

        // Both who look for it are told, with the numbers and the way to it.
        $notices = SystemNotification::query()->orderBy('id')->get();
        $this->assertSame([['store-manager', $this->branch->id], ['admin', null]], $notices->map(fn ($notice): array => [$notice->audience, $notice->store_id])->all());
        $this->assertSame([['transfer_short', 3, 2, 1]], $notices->map(fn ($notice): array => [
            $notice->translation['key'], $notice->translation['quantity'], $notice->translation['received'], $notice->translation['remaining'],
        ])->unique()->values()->all());
        $this->assertStringEndsWith('transfer='.$transfer->id, $notices[0]->link);

        // The order waits for it, and says so.
        $order = $this->openedOrder();
        $this->assertFalse($order['can_ship']);
        $missing = $order['items'][0]['allocations'][1];
        $this->assertSame(['id' => $transfer->id, 'reference' => $transfer->reference(), 'waiting' => 1, 'never_left' => false], $missing['missing_transfer']);
        $steps = collect($order['journey'])->where('step', '!=', 'placed');
        $this->assertSame([['handed_off', 2], ['received', 2], ['handed_off', 1], ['missing', 1]], $steps->map(fn (array $step): array => [$step['step'], $step['quantity']])->values()->all());
        $task = collect($this->signInPortal($this->branchManager)->getJson('/api/store-manager/order-fulfillment-tasks')->assertOk()->json('data.tasks'))->firstWhere('status', 'shortage');
        $this->assertSame($transfer->id, $task['missing_transfer']['id']);
        $this->branchDoes('undo-handoff', OrderItemAllocation::query()->latest('id')->first())->assertStatus(409)->assertJsonPath('error_code', 'handover.already_received');
    }

    public function test_the_same_count_twice_is_one_receipt_and_another_count_is_told(): void
    {
        $this->shortBy(1, of: 3);
        $piece = OrderItemAllocation::query()->first();
        $this->onlineDoes('receive', $piece, ['quantity' => 2])->assertOk();
        $this->onlineDoes('receive', $piece, ['quantity' => 3])->assertStatus(409)->assertJsonPath('error_code', 'handover.already_counted');

        $this->assertSame([['received', 2], ['shortage', 1]], $this->rows());
        $this->assertSame(1, StockTransfer::query()->count());
        $this->assertSame([5, 1], $this->stockAt($this->branch));
    }

    public function test_a_wrong_count_changes_nothing_and_a_full_one_needs_no_follow_up(): void
    {
        $piece = $this->orderOf(2);
        $this->branchDoes('handoff', $piece)->assertOk();
        // A transfer has no receipt of nothing either.
        foreach ([0, 3] as $quantity) {
            $this->onlineDoes('receive', $piece, ['quantity' => $quantity])->assertStatus(422)->assertJsonValidationErrors('quantity');
        }
        $this->assertSame([['in_transit', 2]], $this->rows());

        $this->onlineDoes('receive', $piece, ['quantity' => 2])->assertOk();
        $this->assertSame([['received', 2]], $this->rows());
        $this->assertSame([0, 0], [StockTransfer::query()->count(), SystemNotification::query()->count()]);
        $this->assertSame([4, 0], $this->stockAt($this->branch));
        $this->assertTrue($this->openedOrder()['can_ship']);
    }

    /** Without the product's card no transfer can follow the piece up, but the true count is saved and the order waits for a source. */
    public function test_fewer_pieces_are_received_after_their_product_was_deleted(): void
    {
        $piece = $this->orderOf(2);
        $this->branchDoes('handoff', $piece)->assertOk();
        $this->product->delete();
        $this->onlineDoes('receive', $piece, ['quantity' => 1])->assertOk();

        $this->assertSame([['received', 1], ['shortage', 1]], $this->rows());
        $this->assertSame(0, StockTransfer::query()->count());
    }

    /** The online store confirms on the same record, and the pieces go to the order that waits for them. */
    public function test_what_arrives_later_goes_to_the_order(): void
    {
        $transfer = $this->shortBy(2, of: 3);
        Event::fake([FulfillmentStatusChanged::class]);

        foreach (['one', 'one'] as $key) {
            $this->confirm($transfer, 'receipt', ['quantity' => 1, 'idempotency_key' => $key])->assertOk();
        }
        $this->assertEqualsCanonicalizing([['received', 1], ['shortage', 1], ['received', 1]], $this->rows());
        $this->assertSame([[5, 1], [0, 0]], [$this->stockAt($this->branch), $this->stockAt($this->online)]);
        $this->assertFalse($this->openedOrder()['can_ship']);
        Event::assertDispatched(FulfillmentStatusChanged::class, fn (FulfillmentStatusChanged $event): bool => $event->orderId === $this->order->id);

        $this->confirm($transfer, 'receipt', ['quantity' => 1, 'idempotency_key' => 'two'])->assertOk()->assertJsonPath('data.transfer.status', 'received');
        $this->assertSame([['received', 1], ['received', 1], ['received', 1]], $this->rows());
        $this->assertSame([[4, 0], [0, 0]], [$this->stockAt($this->branch), $this->stockAt($this->online)]);
        $order = $this->openedOrder();
        $this->assertTrue($order['can_ship']);
        $this->assertSame(['handed_off' => 3, 'received' => 3, 'missing' => 2], collect($order['journey'])->whereIn('step', ['handed_off', 'received', 'missing'])
            ->groupBy('step')->map->sum('quantity')->all());
        $this->assertContains('transfer_resolved', SystemNotification::query()->get()->pluck('translation.key'));
        $found = $this->getJson('/api/online-manager/transfers/finished?q=DA-1042')->assertOk()->json('data.transfers');
        $this->assertSame([[$transfer->id, 'DA-1042']], array_map(fn (array $row): array => [$row['id'], $row['order_number']], $found));
    }

    /** Another source has sent the piece meanwhile, or the customer no longer wants it: it is the online store's own stock. */
    #[TestWith(['replaced'])]
    #[TestWith(['cancelled'])]
    public function test_what_arrives_when_the_order_no_longer_waits_goes_into_the_online_stock(string $how): void
    {
        $this->travelTo('2026-12-26 09:00:00');
        $transfer = $this->shortBy(1, of: 2);
        if ($how === 'replaced') {
            $other = $this->otherSource(1);
            $this->onlineDoes('replace', OrderItemAllocation::query()->latest('id')->first(), ['source_store_id' => $other->id])->assertOk();
        } else {
            $this->signInPortal($this->onlineManager)->postJson("/api/online-manager/orders/{$this->order->id}/cancel")->assertOk();
            $this->assertSame([['cancelled_received', 1], ['cancelled_shortage', 1]], $this->rows());
        }
        [$before] = $this->stockAt($this->online);
        $this->travelTo('2026-12-27 09:00:00');

        $this->confirm($transfer, 'receipt', ['quantity' => 1, 'idempotency_key' => 'late'])->assertOk()->assertJsonPath('data.transfer.status', 'received');

        $this->assertSame([$before + 1, 0], $this->stockAt($this->online));
        $this->assertSame([4, 0], $this->stockAt($this->branch));
        // The piece left the branch with the order. The log of the day it arrives says only that the online store has it.
        $this->assertSame([['transfer_in', $this->online->id, 1]], $this->movements('2026-12-27'));
    }

    /** The sender reports, the admin approves, and the pieces are the sender's to sell again (#71). */
    public function test_what_is_found_at_the_place_goes_back_into_its_stock_and_can_be_sent_again(): void
    {
        $this->travelTo('2026-12-26 09:00:00');
        $transfer = $this->shortBy(1, of: 2, left: 0);
        $missing = OrderItemAllocation::query()->latest('id')->first();
        $sources = fn (): array => array_column(collect($this->openedOrder()['items'][0]['allocations'])->firstWhere('id', $missing->id)['alternatives'], 'store_id');
        $this->assertSame([], $sources());
        $this->travelTo('2026-12-27 09:00:00');

        $this->signInPortal($this->branchManager)->postJson("/api/store-manager/transfers/{$transfer->id}/report-found", ['quantity' => 1, 'idempotency_key' => 'found'])->assertOk();
        $this->assertSame([1, 1], $this->stockAt($this->branch));
        $this->assertSame([], $sources());
        $this->signInPortal($this->admin)->postJson("/api/admin/transfers/{$transfer->id}/resolve-found", ['quantity' => 1, 'idempotency_key' => 'approve'])->assertOk();

        $this->assertSame([1, 0], $this->stockAt($this->branch));
        $this->assertSame([['transfer_in', $this->branch->id, 1]], $this->movements('2026-12-27'));
        $this->assertSame([$this->branch->id], $sources());
        $this->onlineDoes('replace', $missing, ['source_store_id' => $this->branch->id])->assertOk();
        $again = OrderItemAllocation::query()->latest('id')->first();
        $this->branchDoes('handoff', $again)->assertOk();
        $this->onlineDoes('receive', $again)->assertOk();
        $this->assertTrue($this->openedOrder()['can_ship']);
        $this->assertSame([0, 0], $this->stockAt($this->branch));
    }

    public function test_the_warehouses_grant_is_used_until_the_pieces_are_back_in_the_warehouse(): void
    {
        $transfer = $this->shortBy(2, of: 3, fromWarehouse: true);
        $consumed = fn (): int => (int) OnlineWarehouseAllowance::query()->sole()->consumed_quantity;
        $this->assertSame(3, $consumed());

        $this->signInPortal($this->admin)->postJson("/api/admin/transfers/{$transfer->id}/report-found", ['quantity' => 1, 'idempotency_key' => 'found'])->assertOk();
        $this->signInPortal($this->admin)->postJson("/api/admin/transfers/{$transfer->id}/resolve-found", ['quantity' => 1, 'idempotency_key' => 'approve'])->assertOk();
        $this->assertSame(2, $consumed());
        $this->confirm($transfer, 'receipt', ['quantity' => 1, 'idempotency_key' => 'late'])->assertOk();

        $this->assertSame(2, $consumed());
        $this->assertSame([5, 0], $this->stockAt($this->warehouse));
    }

    /** Only the admin writes a piece off, and it leaves the books once. */
    public function test_what_is_lost_leaves_the_books_once_and_the_order_still_needs_a_source(): void
    {
        $transfer = $this->shortBy(1, of: 2);
        $lost = ['quantity' => 1, 'reason' => 'ضاعت في الطريق', 'idempotency_key' => 'lost'];
        $this->signInPortal($this->branchManager)->postJson("/api/store-manager/transfers/{$transfer->id}/resolve-lost", $lost)->assertForbidden();
        foreach ([1, 2] as $_press) {
            $this->signInPortal($this->admin)->postJson("/api/admin/transfers/{$transfer->id}/resolve-lost", $lost)->assertOk()->assertJsonPath('data.transfer.status', 'resolved');
        }

        $this->assertSame([4, 0], $this->stockAt($this->branch));
        $this->assertSame([['received', 1], ['shortage', 1]], $this->rows());
        // Its shelf was counted right, so the place that lost a piece on the way can send another one.
        $this->assertSame([$this->branch->id], array_column($this->openedOrder()['items'][0]['allocations'][1]['alternatives'], 'store_id'));
    }

    public function test_a_place_that_is_short_itself_is_no_source_for_what_got_lost_on_its_way(): void
    {
        $piece = $this->orderOf(3);
        $this->branchDoes('shortage', $piece, ['quantity' => 1, 'idempotency_key' => 'shelf'])->assertOk();
        $this->branchDoes('handoff', $piece)->assertOk();
        $this->onlineDoes('receive', $piece, ['quantity' => 1])->assertOk();

        foreach ($this->openedOrder()['items'][0]['allocations'] as $row) {
            $this->assertSame([], $row['alternatives']);
        }
    }

    /** Nobody waits for the order any more, so what arrives is stock, and what does not is looked for all the same. */
    public function test_a_cancelled_orders_pieces_are_counted_short_too(): void
    {
        $piece = $this->orderOf(3);
        $this->branchDoes('handoff', $piece)->assertOk();
        $this->signInPortal($this->onlineManager)->postJson("/api/online-manager/orders/{$this->order->id}/cancel")->assertOk();

        $this->onlineDoes('receive', $piece, ['quantity' => 2])->assertOk()->assertJsonPath('data.allocation.status', 'cancelled_received');

        $this->assertSame([['cancelled_received', 2], ['cancelled_shortage', 1]], $this->rows());
        $this->assertSame([[5, 1], [2, 0]], [$this->stockAt($this->branch), $this->stockAt($this->online)]);
        $this->assertSame('cancelled', $this->order->fresh()->status);
        $this->confirm(StockTransfer::query()->sole(), 'receipt', ['quantity' => 1, 'idempotency_key' => 'late'])->assertOk();
        $this->assertSame([[4, 0], [3, 0]], [$this->stockAt($this->branch), $this->stockAt($this->online)]);
    }

    public function test_the_log_of_the_day_counts_the_pieces_of_the_order_once(): void
    {
        $this->travelTo('2026-12-27 09:00:00');
        $transfer = $this->shortBy(1, of: 3);
        $this->confirm($transfer, 'receipt', ['quantity' => 1, 'idempotency_key' => 'late'])->assertOk();

        $movements = $this->movements('2026-12-27');
        $this->assertSame(['online_order'], array_values(array_unique(array_column($movements, 0))));
        $this->assertSame(-3, array_sum(array_column($movements, 2)));
    }

    private function shortBy(int $missing, int $of, int $left = 4, bool $fromWarehouse = false): StockTransfer
    {
        $piece = $this->orderOf($of, $left, $fromWarehouse);
        ($fromWarehouse ? $this->warehouseDoes(...) : $this->branchDoes(...))('handoff', $piece)->assertOk();
        $this->onlineDoes('receive', $piece, ['quantity' => $of - $missing])->assertOk();

        return StockTransfer::query()->sole();
    }

    /** @param array<string, mixed> $body */
    private function confirm(StockTransfer $transfer, string $step, array $body): TestResponse
    {
        return $this->signInPortal($this->onlineManager)->postJson("/api/online-manager/transfers/{$transfer->id}/{$step}", $body);
    }

    private function otherSource(int $quantity): Store
    {
        [, , $other] = $this->createStoreManagerWithStore('neighbour@example.com', 'الصالحية');
        StoreStockBalance::query()->create(['product_id' => $this->product->id, 'store_id' => $other->id, 'quantity' => $quantity]);
        OnlineSourcePreference::query()->create(['store_id' => $other->id, 'enabled' => true]);
        OnlineProductSourcePreference::query()->create(['product_id' => $this->product->id, 'store_id' => $other->id, 'visible' => true]);

        return $other;
    }

    /** @return list<array{string, int, int}> what moved on a day, where, and how many */
    private function movements(string $date): array
    {
        return array_map(
            fn (array $row): array => [$row['type'], $row['store_id'], $row['quantity_delta']],
            $this->signInPortal($this->admin)->getJson('/api/admin/daily-log?date='.$date)->assertOk()->json('data.movements'),
        );
    }
}
