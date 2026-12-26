<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\SystemNotification;
use App\Models\TreasuryMovement;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class TreasuryVarianceClosureSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
    }

    public function test_closed_surplus_lets_the_full_counted_cash_be_withdrawn_with_the_same_count(): void
    {
        $admin = $this->createAdmin('variance-closure-surplus-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('variance-closure-surplus-branch@example.com', 'Surplus Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

        $countId = $this->recordCount($admin, $branch, '120.00', '100.00')->json('data.count.id');
        $this->adjust($admin, $countId, '100.00', 'Unrecorded cash sale found')->assertCreated()
            ->assertJsonPath('data.adjustment.site_balance_after', '120.00');

        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '120.00',
            'cash_count_id' => $countId,
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()
            ->assertJsonPath('data.withdrawal.amount', '120.00')
            ->assertJsonPath('data.withdrawal.source_balance_after', '0.00')
            ->assertJsonPath('data.withdrawal.management_balance_after', '120.00');
    }

    public function test_an_adjusted_count_cannot_back_a_withdrawal_after_the_ledger_moves_again(): void
    {
        $admin = $this->createAdmin('variance-closure-snapshot-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('variance-closure-snapshot-branch@example.com', 'Snapshot Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

        $countId = $this->recordCount($admin, $branch, '120.00', '100.00')->json('data.count.id');
        $this->adjust($admin, $countId, '100.00', 'Surplus review')->assertCreated();
        $this->recordStoreMovement($branch, $branchManager, 'pos_sale', 2, '10.00');

        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'partial',
            'amount' => '50.00',
            'expected_balance' => '130.00',
            'cash_count_id' => $countId,
            'idempotency_key' => (string) Str::uuid(),
        ])->assertUnprocessable()->assertJsonValidationErrors('cash_count_id');
    }

    public function test_management_treasury_exposes_latest_count_variance_state_and_reversible_movement_ids(): void
    {
        $admin = $this->createAdmin('variance-closure-state-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('variance-closure-state-branch@example.com', 'State Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

        $countId = $this->recordCount($admin, $branch, '70.00', '100.00')->json('data.count.id');
        $site = $this->managementSite($admin, $branch);
        $this->assertSame($countId, $site['latest_count']['id']);
        $this->assertSame('-30.00', $site['latest_count']['variance_amount']);
        $this->assertNull($site['latest_count']['adjustment_reference']);
        $this->assertSame('mismatch', $site['cash_count_status']['state']);

        $reference = $this->adjust($admin, $countId, '100.00', 'Shortage approved')->assertCreated()->json('data.adjustment.reference');
        $site = $this->managementSite($admin, $branch);
        $this->assertSame($reference, $site['latest_count']['adjustment_reference']);
        $this->assertSame('matched', $site['cash_count_status']['state']);

        $withdrawal = $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '70.00',
            'cash_count_id' => $countId,
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $site = $this->managementSite($admin, $branch);
        $this->assertSame('0.00', $site['balance']);
        $this->assertSame('matched', $site['cash_count_status']['state'], 'A withdrawal paired with a closed count must not raise a stale alarm.');

        $ledgerRow = collect($this->signInPortal($admin)->getJson('/api/admin/treasury/management')->json('data.movements'))
            ->firstWhere('reference', $withdrawal->json('data.withdrawal.reference'));
        $managementLeg = TreasuryMovement::query()->where('source_type', 'treasury_withdrawal')->whereNotNull('management_treasury_id')->firstOrFail();
        $this->assertSame($managementLeg->id, $ledgerRow['movement_id']);

        $statement = $this->signInPortal($admin)->getJson('/api/admin/treasury?date=2026-12-03&store_id='.$branch->id)->assertOk();
        $rows = collect($statement->json('data.management_movements'));
        $adjustmentRow = $rows->firstWhere('type', 'treasury_variance_adjustment');
        $adjustmentLeg = TreasuryMovement::query()->where('source_type', 'treasury_variance_adjustment')->firstOrFail();
        $this->assertSame($adjustmentLeg->id, $adjustmentRow['movement_id']);
        $this->assertNull($adjustmentRow['reversed_by']);
        $this->assertSame('-30.00', $adjustmentRow['signed_amount']);
    }

    public function test_a_deferred_variance_stays_visible_after_a_counted_withdrawal(): void
    {
        $admin = $this->createAdmin('variance-closure-deferred-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('variance-closure-deferred-branch@example.com', 'Deferred Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

        $countId = $this->recordCount($admin, $branch, '70.00', '100.00')->json('data.count.id');
        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '100.00',
            'cash_count_id' => $countId,
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.withdrawal.amount', '70.00');

        $site = $this->managementSite($admin, $branch);
        $this->assertSame('30.00', $site['balance']);
        $this->assertSame('mismatch', $site['cash_count_status']['state']);
        $this->assertSame('-30.00', $site['cash_count_status']['current_diff']);
        $this->assertSame('0.00', $site['cash_count_status']['counted_balance'], 'The status reports the cash left after the withdrawal that consumed the count.');

        $this->adjust($admin, $countId, '30.00', 'Deferred shortage approved')->assertCreated()
            ->assertJsonPath('data.adjustment.site_balance_after', '0.00');
        $this->assertSame('matched', $this->managementSite($admin, $branch)['cash_count_status']['state']);
    }

    public function test_reversed_adjustment_is_marked_on_the_store_statement_and_reopens_the_variance(): void
    {
        $admin = $this->createAdmin('variance-closure-reopen-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('variance-closure-reopen-branch@example.com', 'Reopen Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

        $countId = $this->recordCount($admin, $branch, '70.00', '100.00')->json('data.count.id');
        $adjustmentReference = $this->adjust($admin, $countId, '100.00', 'Shortage approved')->json('data.adjustment.reference');
        $adjustmentLeg = TreasuryMovement::query()->where('source_type', 'treasury_variance_adjustment')->firstOrFail();
        $reversal = $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', [
            'movement_id' => $adjustmentLeg->id,
            'store_expected_balance' => '70.00',
            'reason' => 'Cash was found in the safe',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();

        $rows = collect($this->signInPortal($branchManager)->getJson('/api/store-manager/treasury?date=2026-12-03')->assertOk()
            ->json('data.management_movements'));
        $this->assertSame($reversal->json('data.reversal.reference'), $rows->firstWhere('reference', $adjustmentReference)['reversed_by']);
        $reversalRow = $rows->firstWhere('type', 'movement_reversal');
        $this->assertSame($adjustmentReference, $reversalRow['reverses_reference']);
        $this->assertSame('30.00', $reversalRow['signed_amount']);
        $this->assertSame('Cash was found in the safe', $reversalRow['note'], 'Clients localize the reversed reference; the note keeps only the reason.');

        $site = $this->managementSite($admin, $branch);
        $this->assertSame('100.00', $site['balance']);
        $this->assertNull($site['latest_count']['adjustment_reference']);
        $this->assertSame('mismatch', $site['cash_count_status']['state']);
        $this->assertDatabaseHas('system_notifications', [
            'audience' => 'store-manager',
            'store_id' => $branch->id,
            'title' => 'عكس حركة خزينة الإدارة',
        ]);
        $this->assertStringContainsString('بمبلغ −$30.', SystemNotification::query()->where('title', 'تسوية فرق جرد الخزينة')->value('description'));
        $this->assertStringContainsString('بمبلغ +$30.', SystemNotification::query()->where('title', 'عكس حركة خزينة الإدارة')->value('description'));
    }

    public function test_store_manager_workbench_names_management_movements_and_keeps_references(): void
    {
        $admin = $this->createAdmin('variance-closure-workbench-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('variance-closure-workbench-branch@example.com', 'Workbench Branch');
        $this->recordStoreMovement($branch, $branchManager, 'pos_sale', 7, '100.00');

        $countId = $this->recordCount($admin, $branch, '90.00', '100.00')->json('data.count.id');
        $adjustmentReference = $this->adjust($admin, $countId, '100.00', 'Shortage approved')->json('data.adjustment.reference');
        $adjustmentLeg = TreasuryMovement::query()->where('source_type', 'treasury_variance_adjustment')->firstOrFail();
        $reversalReference = $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', [
            'movement_id' => $adjustmentLeg->id,
            'store_expected_balance' => '90.00',
            'reason' => 'Recount pending',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->json('data.reversal.reference');

        $movements = collect($this->signInPortal($branchManager)->getJson('/api/store-manager/dashboard')->assertOk()
            ->json('data.workbench.site.movements'));
        // The sale's own number, as on its receipt and in the daily log.
        $this->assertSame(['POS-000007', $adjustmentReference, $reversalReference], $movements->pluck('reference')->all());
        $this->assertSame(['100.00', '90.00', '100.00'], $movements->pluck('balance_after')->all());
        $this->assertSame(['فاتورة بيع حضوري مؤكدة', 'تسوية فرق جرد', 'عكس حركة'], $movements->pluck('description_ar')->all());
        $this->assertSame('Movement Reversal', $movements->last()['description_en']);
        $this->assertSame($reversalReference, $movements->get(1)['reversed_by']);
    }

    /** @return array<string, mixed> */
    private function managementSite(User $admin, Store $store): array
    {
        return collect($this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()->json('data.sites'))
            ->firstWhere('store.id', $store->id);
    }

    private function recordCount(User $admin, Store $store, string $actual, string $expected): TestResponse
    {
        return $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', [
            'store_id' => $store->id,
            'actual_amount' => $actual,
            'expected_balance' => $expected,
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
    }

    private function adjust(User $admin, int $countId, string $expected, string $reason): TestResponse
    {
        return $this->signInPortal($admin)->postJson('/api/admin/treasury/variance-adjustments', [
            'count_id' => $countId,
            'expected_balance' => $expected,
            'reason' => $reason,
            'idempotency_key' => (string) Str::uuid(),
        ]);
    }

    private function recordStoreMovement(Store $store, User $actor, string $type, int $sourceId, string $amount): void
    {
        TreasuryMovement::query()->create([
            'store_id' => $store->id,
            'movement_type' => $type,
            'source_type' => 'treasury_variance_test',
            'source_id' => $sourceId,
            'signed_amount' => $amount,
            'recorded_by_user_id' => $actor->id,
            'posted_at' => now(),
        ]);
    }
}
