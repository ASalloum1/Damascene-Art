<?php

namespace Tests\Feature\System;

use App\Models\BranchSettlement;
use App\Models\Cart;
use App\Models\CustomerReturnVisit;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Models\TreasuryMovement;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class BranchSettlementSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_zero_count_is_audited_as_shortage_and_can_be_released_and_resent(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('zero-count@example.com', 'Zero Count');
        $online = $this->createOnlineManager();
        $admin = $this->createAdmin('zero-count-admin@example.com');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->createReturnAccrual($manager, $branch, '300.00', 'ORD-ZERO-COUNT');
        $this->recordTreasuryMovement($onlineStore, $online, 'opening_cash', 'zero-opening', '1000.00');
        $id = $this->sendSettlement($online, $branch, '200.00', 'zero-send');
        $receipt = ['amount' => '0', 'idempotency_key' => 'zero-receipt'];
        $this->signInPortal($manager)->postJson('/api/store-manager/settlements/'.$id.'/receipts', $receipt)
            ->assertCreated()->assertJsonPath('data.settlement.status', 'shortage');
        $this->signInPortal($manager)->postJson('/api/store-manager/settlements/'.$id.'/receipts', $receipt)
            ->assertOk()->assertJsonPath('data.replayed', true);
        $this->assertSame(0, DB::table('treasury_movements')->where('store_id', $branch->id)->where('movement_type', 'branch_settlement_receipt')->count());
        $this->signInPortal($manager)->getJson('/api/store-manager/settlements')->assertOk()
            ->assertJsonPath('data.summary.shortage_amount', 200)
            ->assertJsonPath('data.summary.in_transit_amount', 0);
        $this->signInPortal($admin)->postJson('/api/admin/branch-settlements/'.$id.'/shortfall-release', [
            'amount' => '200', 'reason' => 'Cash confirmed lost', 'idempotency_key' => 'zero-release',
        ])->assertCreated()->assertJsonPath('data.settlement.status', 'resolved');
        $this->sendSettlement($online, $branch, '200.00', 'zero-resend');
    }

    public function test_online_manager_sends_from_actual_paid_receivable_once_and_keeps_in_transit_amount_blocked(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('settlement-branch@example.com', 'Settlement Branch');
        $onlineManager = $this->createOnlineManager();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->createReturnAccrual($branchManager, $branch, '300.00', 'ORD-SETTLEMENT-001');
        Store::query()->whereKey($branch->id)->update(['status' => 'open']);
        $this->recordTreasuryMovement($onlineStore, $onlineManager, 'opening_cash', 'online-opening', '1000.00');

        $this->signInPortal($onlineManager)->getJson('/api/online-manager/settlements')
            ->assertOk();

        $send = [
            'branch_store_id' => $branch->id,
            'amount' => '200.00',
            'idempotency_key' => 'send-settlement-001',
        ];
        $created = $this->signInPortal($onlineManager)->postJson('/api/online-manager/settlements', $send)
            ->assertCreated();
        $settlementId = (int) $created->json('data.settlement.id');

        $this->signInPortal($onlineManager)->postJson('/api/online-manager/settlements', $send)
            ->assertOk()
            ->assertJsonPath('data.settlement.id', $settlementId)
            ->assertJsonPath('data.replayed', true);

        $this->assertDatabaseCount('branch_settlements', 1);
        $this->assertDatabaseHas('treasury_movements', [
            'store_id' => $onlineStore->id,
            'movement_type' => 'branch_settlement_sent',
            'source_type' => 'branch_settlement',
            'source_id' => $settlementId,
            'signed_amount' => '-200.00',
        ]);
        $this->assertSame(800.0, (float) DB::table('treasury_movements')->where('store_id', $onlineStore->id)->sum('signed_amount'));

        $this->signInPortal($onlineManager)->getJson('/api/online-manager/settlements')
            ->assertOk()
            ->assertJsonPath('data.branches.0.accrued_amount', 300)
            ->assertJsonPath('data.branches.0.receivable_amount', 300)
            ->assertJsonPath('data.branches.0.in_transit_amount', 200)
            ->assertJsonPath('data.branches.0.available_amount', 100);

        $this->signInPortal($onlineManager)->postJson('/api/online-manager/settlements', [
            ...$send,
            'amount' => '101.00',
            'idempotency_key' => 'send-settlement-too-much',
        ])->assertStatus(422);

        $this->signInPortal($onlineManager)->postJson('/api/online-manager/settlements', [
            ...$send,
            'amount' => '150.00',
        ])->assertStatus(409);

        $this->assertSame(1, DB::table('treasury_movements')->where('store_id', $onlineStore->id)->where('movement_type', 'branch_settlement_sent')->count());
    }

    public function test_online_settlements_stay_a_list_when_an_inactive_branch_sorts_first(): void
    {
        [, , $inactive] = $this->createStoreManagerWithStore('inactive-branch@example.com', 'A Inactive Branch');
        [, , $active] = $this->createStoreManagerWithStore('active-branch@example.com', 'B Active Branch');
        Store::query()->whereKey($inactive->id)->update(['status' => 'inactive']);
        $onlineManager = $this->createOnlineManager();

        $branches = $this->signInPortal($onlineManager)->getJson('/api/online-manager/settlements')
            ->assertOk()->json('data.branches');

        $this->assertTrue(array_is_list($branches));
        $this->assertSame([$active->id], array_column($branches, 'id'));
    }

    public function test_partial_and_late_receipts_add_only_counted_cash_and_keep_shortfall_blocked_until_received(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('settlement-receipt-branch@example.com', 'فرع باب توما');
        $branch->update(['name_en' => 'Bab Touma Branch']);
        $onlineManager = $this->createOnlineManager();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->createReturnAccrual($branchManager, $branch, '300.00', 'ORD-SETTLEMENT-002');
        $this->recordTreasuryMovement($onlineStore, $onlineManager, 'opening_cash', 'online-opening-2', '1000.00');
        $settlementId = $this->sendSettlement($onlineManager, $branch, '200.00', 'send-settlement-002');

        $branchIndex = $this->signInPortal($branchManager)->getJson('/api/store-manager/settlements')->assertOk();
        $this->assertSame(300.0, (float) $branchIndex->json('data.summary.receivable_amount'));

        $receiptPayload = ['amount' => '180.00', 'idempotency_key' => 'receipt-settlement-002'];
        $partial = $this->signInPortal($branchManager)->postJson('/api/store-manager/settlements/'.$settlementId.'/receipts', $receiptPayload)
            ->assertCreated()
            ->assertJsonPath('data.settlement.status', 'shortage')
            ->assertJsonPath('data.replayed', false);

        $this->assertSame(180.0, (float) $partial->json('data.receipt.amount'));
        $this->assertSame(20.0, (float) $partial->json('data.settlement.outstanding_amount'));

        $this->signInPortal($branchManager)->postJson('/api/store-manager/settlements/'.$settlementId.'/receipts', $receiptPayload)
            ->assertOk()
            ->assertJsonPath('data.replayed', true);

        $summaryAfterPartial = $this->signInPortal($branchManager)->getJson('/api/store-manager/settlements')->assertOk();
        $this->assertSame(120.0, (float) $summaryAfterPartial->json('data.summary.receivable_amount'));
        $this->assertSame(20.0, (float) $summaryAfterPartial->json('data.summary.shortage_amount'));
        $this->assertSame(100.0, (float) $summaryAfterPartial->json('data.summary.available_amount'));

        // Every dashboard shows the open shortfall as «قيد التحقق», so the owed total splits into available + under review.
        $onlineReceivable = collect($this->signInPortal($onlineManager)->getJson('/api/online-manager/dashboard')->assertOk()->json('data.workbench.receivables'))
            ->firstWhere('store_id', $branch->id);
        $this->assertSame('20.00', $onlineReceivable['under_review_amount']);
        $this->assertSame('20.00', $this->signInPortal($branchManager)->getJson('/api/store-manager/dashboard')->assertOk()
            ->json('data.workbench.site.receivables.under_review_amount'));
        $adminReceivable = collect($this->signInPortal($this->createAdmin('settlement-receipt-admin@example.com'))->getJson('/api/admin/dashboard')->assertOk()->json('data.workbench.receivables'))
            ->firstWhere('store_id', $branch->id);
        $this->assertSame('20.00', $adminReceivable['under_review_amount']);

        $this->signInPortal($onlineManager)->postJson('/api/online-manager/settlements', [
            'branch_store_id' => $branch->id,
            'amount' => '101.00',
            'idempotency_key' => 'send-settlement-002-too-much',
        ])->assertStatus(422);

        $latePayload = ['amount' => '20.00', 'idempotency_key' => 'receipt-settlement-002-late'];
        $lateReceipt = $this->signInPortal($branchManager)->postJson('/api/store-manager/settlements/'.$settlementId.'/receipts', $latePayload)
            ->assertCreated()
            ->assertJsonPath('data.settlement.status', 'received');
        $lateEventId = (int) $lateReceipt->json('data.receipt.id');

        $this->signInPortal($branchManager)->postJson('/api/store-manager/settlements/'.$settlementId.'/receipts', $latePayload)
            ->assertOk()
            ->assertJsonPath('data.receipt.id', $lateEventId)
            ->assertJsonPath('data.replayed', true);

        $this->assertSame(100.0, (float) $this->signInPortal($onlineManager)->getJson('/api/online-manager/settlements')->json('data.branches.0.available_amount'));
        $this->assertSame(800.0, (float) DB::table('treasury_movements')->where('store_id', $onlineStore->id)->sum('signed_amount'));
        $this->assertSame(400.0, (float) DB::table('treasury_movements')->where('store_id', $branch->id)->sum('signed_amount'));
        $this->assertSame(1, DB::table('treasury_movements')->where('store_id', $onlineStore->id)->where('movement_type', 'branch_settlement_sent')->count());
        $this->assertSame(2, DB::table('treasury_movements')->where('store_id', $branch->id)->where('movement_type', 'branch_settlement_receipt')->count());
        $this->assertSame(1, DB::table('customer_return_visits')->where('status', 'confirmed')->count());
        $this->assertSame(1, DB::table('treasury_movements')->where('movement_type', 'customer_return_refund')->count());
        $this->assertSame(1, SystemNotification::query()->where('audience', 'store-manager')->where('store_id', $branch->id)->where('type', 'financial')->count());
        $this->assertSame(2, SystemNotification::query()->where('audience', 'online-manager')->where('type', 'financial')->count());
        $this->assertSame(1, SystemNotification::query()->where('audience', 'admin')->where('type', 'financial')->count());
        $reference = BranchSettlement::query()->findOrFail($settlementId)->reference();
        $branchName = "\u{2068}فرع باب توما\u{2069}";
        $this->assertSame([
            [
                "أرسل مدير المتجر الإلكتروني $200 إلى {$branchName}. عدّ المبلغ وأكد ما وصل فعلياً.",
                ['key' => 'settlement_sent', 'reference' => $reference, 'amount' => '200.00', 'branch' => 'Bab Touma Branch'],
            ],
            [
                "أكد \u{2068}Store Manager\u{2069} استلام $180 في {$branchName}.",
                ['key' => 'settlement_received', 'reference' => $reference, 'amount' => '180.00', 'branch' => 'Bab Touma Branch', 'recipient' => 'Store Manager'],
            ],
            [
                "أرسل الأونلاين $200 إلى {$branchName}، ووصل $180 فقط. الفرق البالغ $20 قيد التحقق.",
                ['key' => 'settlement_short', 'reference' => $reference, 'branch' => 'Bab Touma Branch', 'sent' => '200.00', 'received' => '180.00', 'missing' => '20.00'],
            ],
            [
                "أكد \u{2068}Store Manager\u{2069} استلام $20 في {$branchName}.",
                ['key' => 'settlement_received', 'reference' => $reference, 'amount' => '20.00', 'branch' => 'Bab Touma Branch', 'recipient' => 'Store Manager'],
            ],
        ], SystemNotification::query()->where('type', 'financial')->orderBy('id')->get()
            ->map(fn (SystemNotification $notification): array => [$notification->description, $notification->translation])->all());

        $onlineNotifications = $this->signInPortal($onlineManager)->getJson('/api/online-manager/notifications')
            ->assertOk();
        $this->assertCount(2, $onlineNotifications->json('data.notifications'));
        $notificationId = (int) $onlineNotifications->json('data.notifications.0.id');
        $this->signInPortal($onlineManager)->postJson('/api/online-manager/notifications/'.$notificationId.'/read')
            ->assertOk()
            ->assertJsonPath('data.notification.read', true);
        $this->assertDatabaseHas('system_notifications', ['id' => $notificationId, 'audience' => 'online-manager', 'is_read' => true]);
    }

    public function test_admin_can_release_a_documented_shortfall_for_a_new_send_but_old_settlement_cannot_be_received_again(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('settlement-release-branch@example.com', 'Settlement Release Branch');
        $onlineManager = $this->createOnlineManager();
        $admin = $this->createAdmin('settlement-admin@example.com');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->createReturnAccrual($branchManager, $branch, '300.00', 'ORD-SETTLEMENT-003');
        $this->recordTreasuryMovement($onlineStore, $onlineManager, 'opening_cash', 'online-opening-3', '1000.00');
        $settlementId = $this->sendSettlement($onlineManager, $branch, '200.00', 'send-settlement-003');
        $this->signInPortal($branchManager)->postJson('/api/store-manager/settlements/'.$settlementId.'/receipts', [
            'amount' => '180.00',
            'idempotency_key' => 'receipt-settlement-003',
        ])->assertCreated();

        $release = [
            'amount' => '20.00',
            'reason' => 'The cash count was audited and the missing amount was confirmed lost.',
            'idempotency_key' => 'release-settlement-003',
        ];
        $released = $this->signInPortal($admin)->postJson('/api/admin/branch-settlements/'.$settlementId.'/shortfall-release', $release)
            ->assertCreated()
            ->assertJsonPath('data.settlement.status', 'resolved')
            ->assertJsonPath('data.resolution.reason', $release['reason']);
        $resolutionId = (int) $released->json('data.resolution.id');

        $this->signInPortal($admin)->postJson('/api/admin/branch-settlements/'.$settlementId.'/shortfall-release', $release)
            ->assertOk()
            ->assertJsonPath('data.resolution.id', $resolutionId)
            ->assertJsonPath('data.replayed', true);
        $this->signInPortal($branchManager)->postJson('/api/admin/branch-settlements/'.$settlementId.'/shortfall-release', $release)
            ->assertForbidden();

        $this->signInPortal($onlineManager)->getJson('/api/online-manager/settlements')
            ->assertOk()
            ->assertJsonPath('data.branches.0.available_amount', 120);
        $this->sendSettlement($onlineManager, $branch, '20.00', 'send-settlement-004');
        $this->signInPortal($branchManager)->postJson('/api/store-manager/settlements/'.$settlementId.'/receipts', [
            'amount' => '20.00',
            'idempotency_key' => 'receipt-settlement-003-late',
        ])->assertStatus(409);

        $this->assertSame(780.0, (float) DB::table('treasury_movements')->where('store_id', $onlineStore->id)->sum('signed_amount'));
        $this->assertSame(2, DB::table('treasury_movements')->where('store_id', $onlineStore->id)->where('movement_type', 'branch_settlement_sent')->count());
        $this->assertSame(1, DB::table('treasury_movements')->where('store_id', $branch->id)->where('movement_type', 'branch_settlement_receipt')->count());
        $this->assertSame(1, DB::table('branch_settlement_events')->where('event_type', 'shortfall_release')->count());
        $this->assertSame(1, SystemNotification::query()->where('audience', 'admin')->where('type', 'financial')->count());
    }

    public function test_only_the_receiving_branch_or_admin_can_confirm_cash_and_actual_receiver_and_location_are_recorded(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('settlement-role-branch@example.com', 'Settlement Role Branch');
        [$otherManager] = $this->createStoreManagerWithStore('settlement-other-branch@example.com', 'Other Settlement Branch');
        $onlineManager = $this->createOnlineManager();
        $admin = $this->createAdmin('settlement-receipt-admin@example.com');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->createReturnAccrual($branchManager, $branch, '300.00', 'ORD-SETTLEMENT-004');
        $this->recordTreasuryMovement($onlineStore, $onlineManager, 'opening_cash', 'online-opening-4', '1000.00');
        $settlementId = $this->sendSettlement($onlineManager, $branch, '200.00', 'send-settlement-005');

        $this->signInPortal($otherManager)->getJson('/api/store-manager/settlements')
            ->assertOk()
            ->assertJsonPath('data.settlements', []);
        $this->signInPortal($otherManager)->postJson('/api/store-manager/settlements/'.$settlementId.'/receipts', [
            'amount' => '200.00',
            'idempotency_key' => 'unauthorized-settlement-receipt',
        ])->assertForbidden();

        $this->signInPortal($admin)->getJson('/api/admin/branch-settlements')
            ->assertOk()
            ->assertJsonPath('data.settlements.0.branch.name', $branch->name);
        $receipt = [
            'amount' => '200.00',
            'idempotency_key' => 'admin-receipt-settlement-005',
        ];
        $received = $this->signInPortal($admin)->postJson('/api/admin/branch-settlements/'.$settlementId.'/receipts', $receipt)
            ->assertCreated()
            ->assertJsonPath('data.settlement.status', 'received')
            ->assertJsonPath('data.receipt.actual_recipient', 'Admin User')
            ->assertJsonPath('data.receipt.received_at_store.name', $branch->name);
        $eventId = (int) $received->json('data.receipt.id');

        $this->signInPortal($admin)->postJson('/api/admin/branch-settlements/'.$settlementId.'/receipts', $receipt)
            ->assertOk()
            ->assertJsonPath('data.receipt.id', $eventId)
            ->assertJsonPath('data.replayed', true);
        $this->signInPortal($admin)->postJson('/api/admin/branch-settlements/'.$settlementId.'/receipts', [
            ...$receipt,
            'amount' => '199.00',
        ])->assertStatus(409);

        $this->assertDatabaseHas('branch_settlement_events', [
            'id' => $eventId,
            'recorded_by_user_id' => $admin->id,
            'actual_recipient_user_id' => $admin->id,
            'received_at_store_id' => $branch->id,
        ]);
        $this->assertSame(400.0, (float) DB::table('treasury_movements')->where('store_id', $branch->id)->sum('signed_amount'));
        $this->assertSame(800.0, (float) DB::table('treasury_movements')->where('store_id', $onlineStore->id)->sum('signed_amount'));
    }

    public function test_dashboard_branch_receivable_tiles_show_what_is_still_owed_after_a_send(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('settlement-tile-branch@example.com', 'Settlement Tile Branch');
        [$otherManager, , $otherBranch] = $this->createStoreManagerWithStore('settlement-tile-other@example.com', 'Settlement Tile Other');
        $onlineManager = $this->createOnlineManager();
        $admin = $this->createAdmin('settlement-tile-admin@example.com');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->createReturnAccrual($branchManager, $branch, '300.00', 'ORD-SETTLEMENT-TILE-1');
        $this->createReturnAccrual($otherManager, $otherBranch, '50.00', 'ORD-SETTLEMENT-TILE-2');
        $this->recordTreasuryMovement($onlineStore, $onlineManager, 'opening_cash', 'online-opening-tile', '1000.00');
        $settlementId = $this->sendSettlement($onlineManager, $branch, '200.00', 'send-settlement-tile');

        // «المستحق» = receivable − in transit: the $200 on its way is no longer owed, so the branch is owed $100.
        $branchTile = fn (): float => (float) collect($this->signInPortal($branchManager)->getJson('/api/store-manager/dashboard')->assertOk()->json('data.metrics'))
            ->firstWhere('key', 'branch_receivable')['amount'];
        $siteDue = fn (array $row): int => max(0, (int) round(((float) $row['receivable_amount'] - (float) $row['in_transit_amount']) * 100));
        $tileAndRows = function (string $role) use ($onlineManager, $admin): array {
            $data = $this->signInPortal($role === 'admin' ? $admin : $onlineManager)->getJson("/api/{$role}/dashboard")->assertOk()->json('data');

            return [(float) collect($data['metrics'])->firstWhere('key', 'branch_receivables')['amount'], $data['workbench']['receivables']];
        };

        $this->assertSame(100.0, $branchTile());
        foreach (['online-manager', 'admin'] as $role) {
            [$tile, $rows] = $tileAndRows($role);
            $this->assertSame(150.0, $tile, $role);
            $this->assertSame(array_sum(array_map($siteDue, $rows)) / 100.0, $tile, $role);
        }

        // A short count leaves $20 under review, and it stays owed.
        $this->signInPortal($branchManager)->postJson('/api/store-manager/settlements/'.$settlementId.'/receipts', [
            'amount' => '180.00',
            'idempotency_key' => 'receipt-settlement-tile',
        ])->assertCreated();

        $this->assertSame(120.0, $branchTile());
        foreach (['online-manager', 'admin'] as $role) {
            [$tile, $rows] = $tileAndRows($role);
            $this->assertSame(170.0, $tile, $role);
        }
    }

    public function test_a_disabled_branch_can_receive_cash_already_sent_to_it(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->createOnlineManager();
        $this->createReturnAccrual($manager, $branch, '20.00', 'ORD-ALREADY-SENT');
        $this->recordTreasuryMovement($online->storeManager->store, $online, 'opening_cash', 'opening', '20.00');
        $id = $this->sendSettlement($online, $branch, '20.00', 'before-disable');
        $branch->update(['status' => 'disabled']);
        $this->signInPortal($manager)->getJson('/api/store-manager/settlements')->assertOk();
        $this->postJson("/api/store-manager/settlements/$id/receipts", [
            'amount' => '20.00', 'idempotency_key' => 'after-disable',
        ])->assertCreated()->assertJsonPath('data.settlement.outstanding_amount', 0);
    }

    private function sendSettlement(User $onlineManager, Store $branch, string $amount, string $key): int
    {
        $response = $this->signInPortal($onlineManager)->postJson('/api/online-manager/settlements', [
            'branch_store_id' => $branch->id,
            'amount' => $amount,
            'idempotency_key' => $key,
        ])->assertCreated();

        return (int) $response->json('data.settlement.id');
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'settlement-online@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }

    private function createReturnAccrual(User $branchManager, Store $branch, string $amount, string $orderNumber): CustomerReturnVisit
    {
        [, $customer] = $this->createCustomer($orderNumber.'@example.com');
        $amountValue = (float) $amount;
        $product = $this->createLegacyProduct($branch, 'Settlement Return Item '.$orderNumber, oldPrice: $amountValue, newPrice: $amountValue, amount: 0);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 0,
            'reserved_quantity' => 0,
        ]);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => $orderNumber,
            'payment_method' => 'bank_transfer',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => $amountValue,
            'total_price_after_coupon' => $amountValue,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 1,
            'sum_price' => $amountValue,
            'product_snapshot' => [
                'product_id' => $product->id,
                'name' => $product->name,
                'image' => $product->image,
                'price' => $amountValue,
            ],
        ]);
        $this->recordTreasuryMovement($branch, $branchManager, 'in_store_sale', 'branch-opening-'.$orderNumber, '500.00');

        $draft = $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'accepted_sellable',
                'reason' => 'customer_preference',
            ]],
        ])->assertCreated();
        $visitId = (int) $draft->json('data.visit.id');

        $confirmed = $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', [
            'actual_paid' => $amount,
        ])->assertOk();
        $this->assertSame($amountValue, (float) $confirmed->json('data.visit.actual_paid'));

        return CustomerReturnVisit::query()->findOrFail($visitId);
    }

    private function recordTreasuryMovement(Store $store, User $actor, string $type, string $source, string $amount): void
    {
        TreasuryMovement::query()->create([
            'store_id' => $store->id,
            'movement_type' => $type,
            'source_type' => $source,
            'source_id' => 1,
            'signed_amount' => $amount,
            'recorded_by_user_id' => $actor->id,
            'posted_at' => now(),
        ]);
    }
}
