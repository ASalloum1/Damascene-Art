<?php

namespace Tests\Feature\System;

use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderItemAllocation;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\HandsOverOrderPieces;
use Tests\TestCase;

/** What a branch reports missing itself is looked for like the shortage of a transfer, though it never left (#71, ADR 0064). */
class OwnShortageFollowUpSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use HandsOverOrderPieces;
    use RefreshDatabase;

    public function test_the_missing_piece_stays_in_the_branchs_books_and_is_followed_up_where_short_transfers_are(): void
    {
        $this->travelTo('2026-12-27 09:00:00');
        $transfer = $this->shortBy(1, of: 3, note: 'ليست على الرف');
        $missing = OrderItemAllocation::query()->latest('id')->first();

        // Four can be sold, as before; the fifth is held until somebody says what became of it (ADR 0010).
        $this->assertSame([5, 1], $this->stockAt($this->branch));
        $this->assertSame([['reserved', 2], ['shortage', 1]], $this->rows());
        $this->assertSame(
            [$missing->id, $this->branch->id, $this->online->id, $this->product->id, 1, 0, 'shortage', null],
            [$transfer->order_item_allocation_id, $transfer->from_store_id, $transfer->to_store_id, $transfer->product_id,
                $transfer->quantity, $transfer->received_quantity, $transfer->status, $transfer->shipped_at],
        );

        $seen = $this->signInPortal($this->branchManager)->getJson('/api/store-manager/transfers')->assertOk()->json('data.transfers.0');
        $this->assertSame(['DA-1042', true, true, 1], [$seen['order_number'], $seen['never_left'], $seen['order_waits'], $seen['outstanding_quantity']]);
        $this->assertSame([['shortage_reported', 1, 'ليست على الرف', 'Store Manager']],
            array_map(fn (array $event): array => [$event['type'], $event['quantity'], $event['reason'], $event['actor_name']], $seen['events']));

        // The order's page names the record, and says that nothing of it is on its way.
        $followUp = ['id' => $transfer->id, 'reference' => $transfer->reference(), 'waiting' => 1, 'never_left' => true];
        $this->assertSame($followUp, $this->openedOrder()['items'][0]['allocations'][1]['missing_transfer']);
        $task = collect($this->signInPortal($this->branchManager)->getJson('/api/store-manager/order-fulfillment-tasks')->assertOk()->json('data.tasks'))->firstWhere('id', $missing->id);
        $this->assertSame($followUp, $task['missing_transfer']);

        // Nobody sent it, so nobody can receive it.
        $this->onTransfer($this->onlineManager, 'online-manager', $transfer, 'receipt', ['quantity' => 1])->assertStatus(409);
        $this->assertSame([5, 1], $this->stockAt($this->branch));
    }

    /** Both who look for it are told, and the online store, which has to choose another source while the customer waits. */
    public function test_a_report_tells_the_branch_the_admin_and_the_online_store_once(): void
    {
        $piece = $this->orderOf(3);
        foreach (['shelf', 'shelf'] as $key) {
            $this->branchDoes('shortage', $piece, ['quantity' => 2, 'idempotency_key' => $key])->assertOk();
        }

        $transfer = StockTransfer::query()->sole();
        $notices = SystemNotification::query()->orderBy('id')->get();
        $this->assertSame([
            ['transfer_never_left', 'store-manager', $this->branch->id, 'نقص في تحويل بضاعة '.$transfer->reference(), '/store/?page=products&tab=transfers&transfer='.$transfer->id],
            ['transfer_never_left', 'admin', null, 'متابعة نقص تحويل بضاعة '.$transfer->reference(), '/admin/?page=stock-transfers&transfer='.$transfer->id],
            ['order_shortage', 'online-manager', null, 'نقص في الطلب DA-1042', '/store/orders?tab=orders&order='.$this->order->id],
        ], $notices->map(fn (SystemNotification $row): array => [$row->translation['key'], $row->audience, $row->store_id, $this->plain($row->title), $row->link])->all());
        $this->assertSame('الناقص قطعتان من صندوق صدف في الحميدية للطلب DA-1042. الكمية محجوزة وقيد التحقق.', $this->plain($notices[0]->description));
        $this->assertSame('الناقص قطعتان من صندوق صدف في الحميدية. اختر مصدراً بديلاً، أو اتفق مع العميل.', $this->plain($notices[2]->description));

        // The bell of each has its own, and nobody has the notice of another.
        $bell = fn (User $who, string $area): array => array_column($this->signInPortal($who)->getJson("/api/{$area}/notifications")->assertOk()->json('data.notifications'), 'title');
        $this->assertSame(['نقص في الطلب DA-1042'], array_map($this->plain(...), $bell($this->onlineManager, 'online-manager')));
        $this->assertSame(['نقص في تحويل بضاعة '.$transfer->reference()], $bell($this->branchManager, 'store-manager'));

        // Another report on the same order is another notice; a hand-over that is taken back is none.
        $this->branchDoes('handoff', $piece)->assertOk();
        $this->branchDoes('undo-handoff', $piece)->assertOk();
        $this->assertSame(3, SystemNotification::query()->count());
        $this->branchDoes('shortage', $piece)->assertOk();
        $this->assertSame(2, SystemNotification::query()->where('translation->key', 'order_shortage')->count());
    }

    /** The branch finds it, the admin approves, and the order that still waits for it has it to prepare again. */
    public function test_what_is_found_while_the_order_waits_goes_to_the_order(): void
    {
        $this->travelTo('2026-12-26 09:00:00');
        $transfer = $this->shortBy(1, of: 2, note: 'ليست على الرف');
        $missing = OrderItemAllocation::query()->latest('id')->first();
        $this->travelTo('2026-12-27 09:00:00');

        $this->reportFound($transfer, 1)->assertOk();
        // Nothing moves before the admin has approved it.
        $this->assertSame([[5, 1], [['reserved', 1], ['shortage', 1]]], [$this->stockAt($this->branch), $this->rows()]);
        $toApprove = SystemNotification::query()->where('audience', 'admin')->sole();
        $this->assertSame('أبلغ المرسل في الحميدية عن العثور على قطعة واحدة من صندوق صدف للطلب DA-1042. بانتظار اعتمادك.', $this->plain($toApprove->description));
        foreach ([1, 2] as $_press) {
            $this->approve($transfer, 1)->assertOk()->assertJsonPath('data.transfer.status', 'resolved')->assertJsonPath('data.transfer.order_waits', false);
        }

        // The order has it: it is not for sale, and no other place has to send it.
        $this->assertSame([4, 0], $this->stockAt($this->branch));
        $this->assertSame([['reserved', 1], ['reserved', 1]], $this->rows());
        $this->assertNull($missing->refresh()->shortage_note);
        $this->assertSame([], $this->movements('2026-12-27'));
        $order = $this->openedOrder();
        $steps = collect($order['journey'])->where('step', '!=', 'placed');
        $this->assertSame([['shortage', 1, 'Store Manager'], ['found', 1, 'Admin User']], $steps->map(fn (array $step): array => [$step['step'], $step['quantity'], $step['by']['name']])->values()->all());

        // From here it is a piece like any other, on time or late: it reaches the online store and the parcel leaves.
        foreach (OrderItemAllocation::query()->get() as $piece) {
            $this->branchDoes('handoff', $piece)->assertOk();
            $this->onlineDoes('receive', $piece)->assertOk();
        }
        $order = $this->openedOrder();
        $this->assertTrue($order['can_ship']);
        $this->assertSame(['handed_off' => 2, 'received' => 2, 'shortage' => 1, 'found' => 1],
            collect($order['journey'])->where('step', '!=', 'placed')->groupBy('step')->map->sum('quantity')->all());
    }

    /** Another source sends it meanwhile, or the customer no longer wants it: it is the branch's own stock again. */
    #[TestWith(['replaced'])]
    #[TestWith(['cancelled'])]
    public function test_what_is_found_when_the_order_no_longer_waits_goes_back_into_the_stock(string $how): void
    {
        $this->travelTo('2026-12-26 09:00:00');
        $transfer = $this->shortBy(1, of: 2);
        $this->reportFound($transfer, 1)->assertOk();
        if ($how === 'replaced') {
            $other = $this->otherSource(1);
            $this->onlineDoes('replace', OrderItemAllocation::query()->latest('id')->first(), ['source_store_id' => $other->id])->assertOk();
            $expected = [['reserved', 1], ['replaced', 1], ['reserved', 1]];
            $before = [5, 1];
        } else {
            $this->signInPortal($this->onlineManager)->postJson("/api/online-manager/orders/{$this->order->id}/cancel")->assertOk();
            $expected = [['cancelled_at_source', 1], ['cancelled_shortage', 1]];
            $before = [6, 1];
        }
        $this->assertSame($before, $this->stockAt($this->branch));
        $this->travelTo('2026-12-27 09:00:00');

        $this->approve($transfer, 1)->assertOk()->assertJsonPath('data.transfer.status', 'resolved');

        $this->assertSame([$before[0], 0], $this->stockAt($this->branch));
        $this->assertSame($expected, $this->rows());
        // It left with the order on the day before, and the log of the day it is found has it back.
        $this->assertSame([['transfer_in', $this->branch->id, 1]], $this->movements('2026-12-27'));
        $closed = SystemNotification::query()->where('audience', 'admin')->sole();
        $this->assertSame('أُغلقت المتابعة. من صندوق صدف للطلب DA-1042: الموجود 1 والمفقود 0.', $this->plain($closed->description));
    }

    /** Only the admin writes a piece off, with a reason, and it leaves the books once. The order goes on as it did. */
    public function test_what_is_lost_leaves_the_books_once_and_the_order_still_needs_a_source(): void
    {
        $transfer = $this->shortBy(1, of: 2);
        $lost = ['quantity' => 1, 'reason' => 'كُسرت عند التنظيف'];
        $this->onTransfer($this->branchManager, 'store-manager', $transfer, 'resolve-lost', $lost)->assertForbidden();
        $this->onTransfer($this->admin, 'admin', $transfer, 'resolve-lost', ['quantity' => 1])->assertStatus(422)->assertJsonValidationErrors('reason');
        foreach ([1, 2] as $_press) {
            $this->onTransfer($this->admin, 'admin', $transfer, 'resolve-lost', $lost)->assertOk()->assertJsonPath('data.transfer.status', 'resolved');
        }

        $this->assertSame([4, 0], $this->stockAt($this->branch));
        $this->assertSame([['reserved', 1], ['shortage', 1]], $this->rows());
        $order = $this->openedOrder();
        $this->assertFalse($order['can_ship']);
        $this->assertSame([0, []], [$order['items'][0]['allocations'][1]['missing_transfer']['waiting'], $order['items'][0]['allocations'][1]['alternatives']]);
        $this->reportFound($transfer, 1)->assertStatus(409);
    }

    public function test_two_of_three_are_found_and_one_is_lost(): void
    {
        $transfer = $this->shortBy(3, of: 3);
        $this->assertSame([7, 3], $this->stockAt($this->branch));

        $this->reportFound($transfer, 2)->assertOk();
        // What was found cannot be written off, and no more than the branch reported can be approved.
        $this->onTransfer($this->admin, 'admin', $transfer, 'resolve-lost', ['quantity' => 2, 'reason' => 'ضاعت'])->assertStatus(422);
        $this->approve($transfer, 3)->assertStatus(422);
        $this->approve($transfer, 2)->assertOk()->assertJsonPath('data.transfer.status', 'shortage')->assertJsonPath('data.transfer.outstanding_quantity', 1);
        $this->assertSame([5, 1], $this->stockAt($this->branch));
        $this->assertEqualsCanonicalizing([['shortage', 1], ['reserved', 2]], $this->rows());
        $this->assertSame('الناقص قطعة واحدة من صندوق صدف في الحميدية للطلب DA-1042. الكمية محجوزة وقيد التحقق.',
            $this->plain(SystemNotification::query()->where('audience', 'admin')->sole()->description));

        $this->onTransfer($this->admin, 'admin', $transfer, 'resolve-lost', ['quantity' => 1, 'reason' => 'ضاعت'])->assertOk()->assertJsonPath('data.transfer.status', 'resolved');
        $this->assertSame([4, 0], $this->stockAt($this->branch));
        $this->assertEqualsCanonicalizing([['shortage', 1], ['reserved', 2]], $this->rows());
        $this->assertSame('أُغلقت المتابعة. من صندوق صدف للطلب DA-1042: الموجود 2 والمفقود 1.',
            $this->plain(SystemNotification::query()->where('audience', 'admin')->sole()->description));
    }

    public function test_a_piece_that_was_found_can_be_missing_again(): void
    {
        $first = $this->shortBy(1, of: 1);
        $piece = OrderItemAllocation::query()->sole();
        $this->reportFound($first, 1)->assertOk();
        $this->approve($first, 1)->assertOk();
        $this->assertSame([['reserved', 1]], $this->rows());

        $this->branchDoes('shortage', $piece, ['quantity' => 1, 'idempotency_key' => 'again'])->assertOk();

        $second = StockTransfer::query()->latest('id')->first();
        $this->assertNotSame($first->id, $second->id);
        $this->assertSame([5, 1], $this->stockAt($this->branch));
        $this->assertSame($second->id, $this->openedOrder()['items'][0]['allocations'][0]['missing_transfer']['id']);
        $this->assertSame(['shortage', 'found', 'shortage'], collect($this->openedOrder()['journey'])->pluck('step')->reject('placed')->values()->all());
    }

    /** The grant is used until the piece stands in the warehouse again: the shop never offers more than is there. */
    public function test_the_warehouses_grant_comes_back_with_the_pieces_and_not_before(): void
    {
        $consumed = fn (): int => (int) OnlineWarehouseAllowance::query()->sole()->consumed_quantity;
        $transfer = $this->shortBy(3, of: 3, fromWarehouse: true);
        $this->assertSame([[7, 3], 3], [$this->stockAt($this->warehouse), $consumed()]);

        // One goes to the order that waits, which uses its grant.
        $this->reportFound($transfer, 1, byWarehouse: true)->assertOk();
        $this->approve($transfer, 1)->assertOk();
        $this->assertSame([[6, 2], 3], [$this->stockAt($this->warehouse), $consumed()]);

        // The customer gives the order up: that one is free again. The two missing ones are still looked for.
        $this->signInPortal($this->onlineManager)->postJson("/api/online-manager/orders/{$this->order->id}/cancel")->assertOk();
        $this->assertSame([[7, 2], 2], [$this->stockAt($this->warehouse), $consumed()]);

        $this->reportFound($transfer, 1, byWarehouse: true, key: 'second')->assertOk();
        $this->approve($transfer, 1, key: 'approve second')->assertOk();
        $this->assertSame([[7, 1], 1], [$this->stockAt($this->warehouse), $consumed()]);

        // The lost one was sold online once and never comes back, so its part of the grant is gone with it.
        $this->onTransfer($this->admin, 'admin', $transfer, 'resolve-lost', ['quantity' => 1, 'reason' => 'ضاعت'])->assertOk();
        $this->assertSame([[6, 0], 1], [$this->stockAt($this->warehouse), $consumed()]);
    }

    /** Both have it among their work until it is settled, the branch's part done or not. */
    public function test_the_branch_and_the_admin_have_it_on_their_homes_until_it_is_settled(): void
    {
        $transfer = $this->shortBy(2, of: 3);
        $home = function (string $who): array {
            $board = $this->signInPortal($who === 'admin' ? $this->admin : $this->branchManager)->getJson("/api/{$who}/dashboard")->assertOk()->json('data.workbench');
            $key = $who === 'admin' ? 'transfer_differences_awaiting_review' : 'transfer_shortages_to_follow_up';

            return [$board['counts'][$key], array_map(fn (array $task): array => [$task['item_id'], $task['quantity'], $this->plain($task['ar']['title']), $this->plain($task['ar']['subtitle'])],
                array_values(array_filter($board['tasks'], fn (array $task): bool => $task['key'] === $key)))];
        };

        $title = 'نقص في صندوق صدف: قطعتان';
        $this->assertSame([1, [[$transfer->id, 2, $title, 'للطلب DA-1042 · ابحث عنها عندك']]], $home('store-manager'));
        $this->assertSame([1, [[$transfer->id, 2, $title, 'الحميدية · للطلب DA-1042 · لم تُرسل']]], $home('admin'));

        $this->reportFound($transfer, 2)->assertOk();
        $this->assertSame([1, [[$transfer->id, 2, $title, 'للطلب DA-1042 · بانتظار اعتماد مدير المتاجر لما وُجد']]], $home('store-manager'));

        $this->approve($transfer, 1)->assertOk();
        $this->assertSame([1, 'نقص في صندوق صدف: قطعة واحدة'], [$home('admin')[0], $home('admin')[1][0][2]]);
        $this->approve($transfer, 1, key: 'rest')->assertOk();
        $this->assertSame([[0, []], [0, []]], [$home('store-manager'), $home('admin')]);
    }

    /** A product that is counted without places (ADR 0043) has no books to hold a piece in. Its shortage finds a source, as before. */
    public function test_pieces_without_a_place_in_the_books_are_not_followed_up(): void
    {
        $piece = $this->orderOf(1);
        $piece->update(['stock_type' => 'legacy']);

        $this->branchDoes('shortage', $piece)->assertOk()->assertJsonPath('data.task.status', 'shortage')->assertJsonPath('data.task.missing_transfer', null);

        $this->assertSame([[4, 0], 0], [$this->stockAt($this->branch), StockTransfer::query()->count()]);
        $this->assertSame(['order_shortage'], SystemNotification::query()->get()->pluck('translation.key')->all());
    }

    private function shortBy(int $missing, int $of, bool $fromWarehouse = false, ?string $note = null): StockTransfer
    {
        $piece = $this->orderOf($of, fromWarehouse: $fromWarehouse);
        ($fromWarehouse ? $this->warehouseDoes(...) : $this->branchDoes(...))('shortage', $piece, ['quantity' => $missing, 'note' => $note, 'idempotency_key' => 'shelf'])->assertOk();

        return StockTransfer::query()->sole();
    }

    private function reportFound(StockTransfer $transfer, int $quantity, bool $byWarehouse = false, string $key = 'found'): TestResponse
    {
        return $this->onTransfer($byWarehouse ? $this->admin : $this->branchManager, $byWarehouse ? 'admin' : 'store-manager', $transfer, 'report-found', ['quantity' => $quantity, 'idempotency_key' => $key]);
    }

    private function approve(StockTransfer $transfer, int $quantity, string $key = 'approve'): TestResponse
    {
        return $this->onTransfer($this->admin, 'admin', $transfer, 'resolve-found', ['quantity' => $quantity, 'idempotency_key' => $key]);
    }

    /** @param array<string, mixed> $body */
    private function onTransfer(mixed $who, string $area, StockTransfer $transfer, string $step, array $body): TestResponse
    {
        return $this->signInPortal($who)->postJson("/api/{$area}/transfers/{$transfer->id}/{$step}", ['idempotency_key' => $step, ...$body]);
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

    /** The words without the marks that keep names and numbers in their own direction. */
    private function plain(string $text): string
    {
        return preg_replace('/[\x{2066}-\x{2069}]/u', '', $text);
    }
}
