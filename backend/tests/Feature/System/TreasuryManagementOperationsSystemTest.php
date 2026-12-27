<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\SystemNotification;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\treasury\FinancialReportService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class TreasuryManagementOperationsSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_the_log_brings_every_movement_page_by_page_with_the_latest_first(): void
    {
        $admin = $this->createAdmin('treasury-log-pages@example.com');
        $this->signInPortal($admin);
        foreach (range(1, 12) as $number) {
            $this->postJson('/api/admin/treasury/deposits', [
                'amount' => $number, 'expected_balance' => (string) ($number * ($number - 1) / 2), 'idempotency_key' => "log-{$number}", 'note' => "Deposit {$number}",
            ])->assertCreated();
        }
        $last = $this->getJson('/api/admin/treasury/management')->assertOk()->assertJsonCount(12, 'data.movements')
            ->assertJsonPath('data.movements_page', ['page' => 1, 'per_page' => 25, 'total' => 12])
            ->assertJsonPath('data.movements.0.note', 'Deposit 12')->assertJsonPath('data.movements.0.balance_after', '78.00')
            ->json('data.movements.0.movement_id');
        // A reversal stands over what it takes back, and names it.
        $this->postJson('/api/admin/treasury/reversals', ['movement_id' => $last, 'management_expected_balance' => '78.00', 'reason' => 'Typed twice', 'idempotency_key' => 'log-back'])->assertCreated();

        $first = $this->getJson('/api/admin/treasury/management?page=1&per_page=10')->assertOk()->assertJsonCount(10, 'data.movements')
            ->assertJsonPath('data.movements_page.total', 13)
            ->assertJsonPath('data.movements.0.type', 'movement_reversal')->assertJsonPath('data.movements.0.signed_amount', '-12.00')
            ->assertJsonPath('data.movements.0.direction', 'outgoing')->assertJsonPath('data.movements.0.note', 'Typed twice')
            ->assertJsonPath('data.movements.0.movement_id', null);
        $this->assertSame($first->json('data.movements.0.reference'), $first->json('data.movements.1.reversed_by'));
        $this->assertSame($first->json('data.movements.0.original_reference'), $first->json('data.movements.1.reference'));
        $this->assertSame(
            ['Deposit 3', 'Deposit 2', 'Deposit 1'],
            $this->getJson('/api/admin/treasury/management?page=2&per_page=10')->assertOk()->json('data.movements.*.note'),
        );
        $this->getJson('/api/admin/treasury/management?page=0')->assertUnprocessable()->assertJsonValidationErrors('page');
        $this->getJson('/api/admin/treasury/management?per_page=1000')->assertUnprocessable()->assertJsonValidationErrors('per_page');
    }

    public function test_admin_can_spend_by_category_and_retries_do_not_post_twice(): void
    {
        $admin = $this->createAdmin('treasury-operations-spending-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-operations-spending-branch@example.com', 'Spending Branch');
        $this->recordManagementMovement($admin, 'management_opening', 1, '100.00');

        $payload = [
            'amount' => '10.00',
            'category' => 'other',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ];

        $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', $payload)->assertUnprocessable();
        $this->assertSame(1, TreasuryMovement::query()->count());

        $payload['note'] = 'Replacement key for machine oil';
        $created = $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', $payload)->assertCreated();
        $spendingId = $created->json('data.spending.id');
        $created->assertJsonPath('data.spending.category', 'other')
            ->assertJsonPath('data.spending.amount', '10.00')
            ->assertJsonPath('data.spending.management_balance_before', '100.00')
            ->assertJsonPath('data.spending.management_balance_after', '90.00')
            ->assertJsonPath('data.replayed', false);

        $movementCount = TreasuryMovement::query()->count();
        $retry = $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', $payload)->assertOk();
        $retry->assertJsonPath('data.spending.id', $spendingId)
            ->assertJsonPath('data.replayed', true);
        $this->assertSame($movementCount, TreasuryMovement::query()->count());

        $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [...$payload, 'note' => 'Different request'])->assertStatus(409);

        foreach ([['owner_draw', '90.00'], ['general_admin', '85.00']] as [$category, $expectedBalance]) {
            $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [
                'amount' => '5.00',
                'category' => $category,
                'expected_balance' => $expectedBalance,
                'idempotency_key' => (string) Str::uuid(),
            ])->assertCreated()->assertJsonPath('data.spending.note', null);
        }

        $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [
            'amount' => '5.00',
            'category' => 'salaries',
            'expected_balance' => '80.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.spending.note', null);

        $management = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()
            ->assertJsonPath('data.management.balance', '75.00')
            ->assertJsonPath('data.spending_summary.by_category.other', '10.00')
            ->assertJsonPath('data.spending_summary.by_category.salaries', '5.00')
            ->assertJsonPath('data.spending_summary.by_category.owner_draw', '5.00')
            ->assertJsonPath('data.spending_summary.by_category.general_admin', '5.00')
            ->assertJsonPath('data.spending_summary.total', '25.00');
        $this->assertEqualsCanonicalizing(
            ['management_treasury_spending', 'management_treasury_spending', 'management_treasury_spending', 'management_treasury_spending'],
            collect($management->json('data.movements'))->pluck('type')->all(),
        );

        $this->assertSame(0, TreasuryMovement::query()->where('store_id', $branch->id)->count());
        $this->assertSame(5, TreasuryMovement::query()->where('management_treasury_id', 1)->count());
        $this->assertSame(0, SystemNotification::query()->count());
        $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [
            'amount' => '75.01',
            'category' => 'salaries',
            'expected_balance' => '75.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertUnprocessable();
        $this->assertSame('75.00', $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->json('data.management.balance'));
    }

    public function test_direct_deposit_requires_a_note_and_retries_do_not_post_twice(): void
    {
        $admin = $this->createAdmin('treasury-operations-deposit-admin@example.com');
        $this->recordManagementMovement($admin, 'management_opening', 1, '100.00');

        $depositPayload = [
            'amount' => '10.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ];
        $this->signInPortal($admin)->postJson('/api/admin/treasury/deposits', $depositPayload)->assertUnprocessable();
        $depositPayload['note'] = 'Cash returned to management';
        $deposit = $this->signInPortal($admin)->postJson('/api/admin/treasury/deposits', $depositPayload)->assertCreated()
            ->assertJsonPath('data.deposit.amount', '10.00')
            ->assertJsonPath('data.deposit.management_balance_after', '110.00');
        $depositId = $deposit->json('data.deposit.id');
        $depositMovementCount = TreasuryMovement::query()->count();
        $this->signInPortal($admin)->postJson('/api/admin/treasury/deposits', $depositPayload)->assertOk()
            ->assertJsonPath('data.deposit.id', $depositId)
            ->assertJsonPath('data.replayed', true);
        $this->assertSame($depositMovementCount, TreasuryMovement::query()->count());
        $this->signInPortal($admin)->postJson('/api/admin/treasury/deposits', [...$depositPayload, 'note' => 'Changed note'])->assertStatus(409);

        $management = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()
            ->assertJsonPath('data.management.balance', '110.00');
        $this->assertSame('management_treasury_deposit', $management->json('data.movements.0.type'));
        $this->assertSame(2, TreasuryMovement::query()->where('management_treasury_id', 1)->count());
        $this->assertSame(0, SystemNotification::query()->count());
    }

    public function test_store_funding_is_atomic_notified_and_visible_to_store_manager(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-operations-funding-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-operations-funding-branch@example.com', 'Funded Branch');
        $this->recordManagementMovement($admin, 'management_opening', 1, '100.00');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '20.00');

        $fundingPayload = [
            'store_id' => $branch->id,
            'amount' => '25.00',
            'management_expected_balance' => '100.00',
            'store_expected_balance' => '20.00',
            'idempotency_key' => (string) Str::uuid(),
        ];
        $funding = $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', $fundingPayload)->assertCreated();
        $fundingId = $funding->json('data.funding.id');
        $funding->assertJsonPath('data.funding.management_balance_after', '75.00')
            ->assertJsonPath('data.funding.store_balance_after', '45.00')
            ->assertJsonPath('data.funding.destination_store.id', $branch->id);
        $management = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk();
        $this->assertContains('site_cash_funding', collect($management->json('data.movements'))->pluck('type')->all());

        $siteStatement = $this->signInPortal($branchManager)->getJson('/api/store-manager/treasury?date=2026-12-03')->assertOk();
        $siteStatement->assertJsonPath('data.calculated_balance', '45.00')
            ->assertJsonPath('data.management_movements.0.type', 'site_cash_funding')
            ->assertJsonPath('data.management_movements.0.signed_amount', '25.00')
            ->assertJsonPath('data.management_movements.0.reference', $funding->json('data.funding.reference'))
            ->assertJsonPath('data.management_movements.0.recorded_by', 'Admin User');

        $this->assertDatabaseHas('treasury_movements', [
            'store_id' => null,
            'management_treasury_id' => 1,
            'movement_type' => 'management_treasury_site_funding',
            'source_type' => 'site_cash_funding',
            'source_id' => $fundingId,
            'signed_amount' => '-25.00',
        ]);
        $this->assertDatabaseHas('treasury_movements', [
            'store_id' => $branch->id,
            'management_treasury_id' => null,
            'movement_type' => 'site_cash_funding',
            'source_type' => 'site_cash_funding',
            'source_id' => $fundingId,
            'signed_amount' => '25.00',
        ]);
        $notification = SystemNotification::query()->where('audience', 'store-manager')->firstOrFail();
        $this->assertSame($branch->id, $notification->store_id);
        $this->assertSame('تغذية من خزينة الإدارة', $notification->title);
        $this->assertStringContainsString('/store/?page=financial-reports', $notification->link);
        $this->assertStringContainsString('بمبلغ $25 من', $notification->description);

        $movementCount = TreasuryMovement::query()->count();
        $notificationCount = SystemNotification::query()->count();
        $retry = $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', $fundingPayload)->assertOk();
        $retry->assertJsonPath('data.funding.id', $fundingId)->assertJsonPath('data.replayed', true);
        $this->assertSame($movementCount, TreasuryMovement::query()->count());
        $this->assertSame($notificationCount, SystemNotification::query()->count());

        $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [...$fundingPayload, 'amount' => '24.00'])->assertStatus(409);
        $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [
            ...$fundingPayload,
            'amount' => '5.00',
            'idempotency_key' => (string) Str::uuid(),
            'management_expected_balance' => '75.00',
            'store_expected_balance' => '20.00',
        ])->assertStatus(409);
        $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [
            ...$fundingPayload,
            'amount' => '86.00',
            'idempotency_key' => (string) Str::uuid(),
            'management_expected_balance' => '75.00',
            'store_expected_balance' => '45.00',
        ])->assertUnprocessable();

        $this->assertSame(2, TreasuryMovement::query()->where('store_id', $branch->id)->count());
        $this->assertSame(2, TreasuryMovement::query()->where('management_treasury_id', 1)->count());
    }

    public function test_only_admin_can_access_management_operation_endpoints(): void
    {
        $admin = $this->createAdmin('treasury-operations-auth-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-operations-auth-branch@example.com', 'Auth Branch');
        $online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $onlineManager = $this->createOnlineManager($online);

        $payloads = [
            '/api/admin/treasury/spending' => ['amount' => '1.00', 'category' => 'salaries', 'expected_balance' => '0.00', 'idempotency_key' => (string) Str::uuid()],
            '/api/admin/treasury/deposits' => ['amount' => '1.00', 'expected_balance' => '0.00', 'note' => 'Opening cash', 'idempotency_key' => (string) Str::uuid()],
            '/api/admin/treasury/funding' => ['store_id' => $branch->id, 'amount' => '1.00', 'management_expected_balance' => '0.00', 'store_expected_balance' => '0.00', 'idempotency_key' => (string) Str::uuid()],
        ];

        $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk();
        foreach ($payloads as $path => $payload) {
            foreach ([$branchManager, $onlineManager] as $unauthorizedActor) {
                $this->signInPortal($unauthorizedActor)->postJson($path, $payload)->assertForbidden();
            }
        }
    }

    public function test_management_view_reports_todays_opening_inflows_and_outflows(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 2)->setTime(12, 0));
        $admin = $this->createAdmin('treasury-operations-today-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-operations-today-branch@example.com', 'Today Branch');
        $this->recordManagementMovement($admin, 'management_opening', 1, '100.00');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '40.00');

        $this->travelTo(now()->setDate(2026, 12, 2)->setTime(22, 30));
        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'partial',
            'amount' => '15.00',
            'expected_balance' => '40.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [
            'amount' => '30.00',
            'category' => 'salaries',
            'expected_balance' => '115.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [
            'store_id' => $branch->id,
            'amount' => '5.00',
            'management_expected_balance' => '85.00',
            'store_expected_balance' => '25.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();

        $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()
            ->assertJsonPath('data.management.balance', '80.00')
            ->assertJsonPath('data.management.today.business_date', '2026-12-03')
            ->assertJsonPath('data.management.today.opening_balance', '100.00')
            ->assertJsonPath('data.management.today.incoming_amount', '15.00')
            ->assertJsonPath('data.management.today.outgoing_amount', '35.00');
        $this->signInPortal($branchManager)->getJson('/api/store-manager/treasury')->assertOk()
            ->assertJsonPath('data.date', '2026-12-03')
            ->assertJsonPath('data.opening_balance', '40.00')
            ->assertJsonPath('data.incoming_amount', '5.00')
            ->assertJsonPath('data.outgoing_amount', '15.00');
        $this->assertDatabaseHas('system_notifications', [
            'link' => '/store/?page=financial-reports&tab=treasury&date=2026-12-03',
        ]);
    }

    public function test_the_service_names_the_refused_operation_for_non_admin_actors(): void
    {
        [$branchManager] = $this->createStoreManagerWithStore('treasury-operations-message-branch@example.com', 'Message Branch');

        $this->expectException(HttpException::class);
        $this->expectExceptionMessage('Only the store administrator can spend from the management treasury.');
        app(FinancialReportService::class)->spendManagementTreasury($branchManager, [
            'amount' => '1.00', 'category' => 'salaries', 'expected_balance' => '0.00', 'idempotency_key' => (string) Str::uuid(),
        ]);
    }

    public function test_online_cod_funding_is_visible_to_its_manager_and_notified_to_online_audience(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(14, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-operations-online-admin@example.com');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $onlineManager = $this->createOnlineManager($onlineStore);
        $this->recordManagementMovement($admin, 'management_opening', 1, '30.00');
        $this->recordStoreMovement($onlineStore, $onlineManager, 'opening_balance', 1, '5.00');

        $funding = $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [
            'store_id' => $onlineStore->id,
            'amount' => '10.00',
            'management_expected_balance' => '30.00',
            'store_expected_balance' => '5.00',
            'note' => 'COD change float',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()
            ->assertJsonPath('data.funding.management_balance_after', '20.00')
            ->assertJsonPath('data.funding.store_balance_after', '15.00');

        $statement = $this->signInPortal($onlineManager)->getJson('/api/online-manager/treasury?date=2026-12-03')->assertOk();
        $statement->assertJsonPath('data.calculated_balance', '15.00')
            ->assertJsonPath('data.management_movements.0.type', 'site_cash_funding')
            ->assertJsonPath('data.management_movements.0.reference', $funding->json('data.funding.reference'))
            ->assertJsonPath('data.management_movements.0.signed_amount', '10.00')
            ->assertJsonPath('data.management_movements.0.note', 'COD change float');

        $notification = SystemNotification::query()->where('audience', 'online-manager')->firstOrFail();
        $this->assertNull($notification->store_id);
        $this->assertSame('تغذية من خزينة الإدارة', $notification->title);
        $this->assertStringContainsString($onlineStore->name, $notification->description);
    }

    public function test_admin_management_lists_only_active_cash_selling_sites(): void
    {
        $admin = $this->createAdmin('treasury-operations-sites-admin@example.com');
        [, , $legacyOpenBranch] = $this->createStoreManagerWithStore('treasury-cash-site-one@example.com', 'Branch One');
        $legacyOpenBranch->forceFill(['status' => 'open'])->save();
        $this->createStoreManagerWithStore('treasury-cash-site-two@example.com', 'Branch Two');
        $this->createStoreManagerWithStore('treasury-cash-site-three@example.com', 'Branch Three');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $this->recordStoreMovement($legacyOpenBranch, $admin, 'opening_cash', 1, '100.10');
        $this->recordStoreMovement(Store::query()->where('system_key', 'online-store')->firstOrFail(), $admin, 'opening_cash', 2, '0.25');

        $response = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()
            ->assertJsonPath('data.sites_total', '100.35');
        $sites = collect($response->json('data.sites'));

        $this->assertCount(4, $sites);
        $this->assertEqualsCanonicalizing(['online', 'physical', 'physical', 'physical'], $sites->pluck('store.kind')->all());
        $this->assertTrue($sites->contains(fn (array $site): bool => $site['store']['id'] === $legacyOpenBranch->id));
        $this->assertFalse($sites->contains(fn (array $site): bool => $site['store']['id'] === $warehouse->id));
    }

    public function test_admin_can_close_the_latest_cash_count_variance_with_a_reasoned_site_only_movement(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-variance-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-variance-branch@example.com', 'Variance Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

        $count = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', [
            'store_id' => $branch->id,
            'actual_amount' => '70.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $countId = $count->json('data.count.id');
        $payload = [
            'count_id' => $countId,
            'expected_balance' => '100.00',
            'reason' => 'Shortage reviewed and approved',
            'idempotency_key' => (string) Str::uuid(),
        ];

        $adjustment = $this->signInPortal($admin)->postJson('/api/admin/treasury/variance-adjustments', $payload)->assertCreated();
        $adjustmentId = $adjustment->json('data.adjustment.id');
        $adjustment->assertJsonPath('data.adjustment.count.id', $countId)
            ->assertJsonPath('data.adjustment.variance_amount', '-30.00')
            ->assertJsonPath('data.adjustment.site_balance_before', '100.00')
            ->assertJsonPath('data.adjustment.site_balance_after', '70.00')
            ->assertJsonPath('data.replayed', false);

        $this->assertSame(2, TreasuryMovement::query()->where('store_id', $branch->id)->count());
        $this->assertSame(0, TreasuryMovement::query()->whereNotNull('management_treasury_id')->count());
        $this->assertDatabaseHas('treasury_cash_counts', [
            'id' => $countId,
            'actual_amount' => '70.00',
            'calculated_amount' => '100.00',
            'variance_amount' => '-30.00',
        ]);

        $retry = $this->signInPortal($admin)->postJson('/api/admin/treasury/variance-adjustments', $payload)->assertOk();
        $retry->assertJsonPath('data.adjustment.id', $adjustmentId)->assertJsonPath('data.replayed', true);
        $this->signInPortal($branchManager)->postJson('/api/admin/treasury/variance-adjustments', $payload)->assertForbidden();
        $this->signInPortal($branchManager)->getJson('/api/store-manager/treasury?date=2026-12-03')->assertOk()
            ->assertJsonPath('data.calculated_balance', '70.00')
            ->assertJsonPath('data.movements.1.source_type', 'treasury_variance_adjustment');
    }

    public function test_delayed_variance_adjustment_applies_to_the_current_ledger_balance(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-variance-delayed-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-variance-delayed-branch@example.com', 'Delayed Variance Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

        $count = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', [
            'store_id' => $branch->id,
            'actual_amount' => '70.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $this->recordStoreMovement($branch, $branchManager, 'cash_sale', 2, '50.00');

        $this->signInPortal($admin)->postJson('/api/admin/treasury/variance-adjustments', [
            'count_id' => $count->json('data.count.id'),
            'expected_balance' => '150.00',
            'reason' => 'Deferred shortage review',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()
            ->assertJsonPath('data.adjustment.variance_amount', '-30.00')
            ->assertJsonPath('data.adjustment.site_balance_before', '150.00')
            ->assertJsonPath('data.adjustment.site_balance_after', '120.00');

        $sites = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()->json('data.sites');
        $site = collect($sites)->firstWhere('store.id', $branch->id);
        $this->assertSame('120.00', $site['balance']);
    }

    public function test_only_the_latest_cash_count_can_have_its_variance_adjusted(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-variance-latest-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-variance-latest-branch@example.com', 'Latest Variance Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

        $oldCount = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', [
            'store_id' => $branch->id,
            'actual_amount' => '90.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $newCount = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', [
            'store_id' => $branch->id,
            'actual_amount' => '80.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $payload = [
            'count_id' => $oldCount->json('data.count.id'),
            'expected_balance' => '100.00',
            'reason' => 'Older count variance',
            'idempotency_key' => (string) Str::uuid(),
        ];

        $this->signInPortal($admin)->postJson('/api/admin/treasury/variance-adjustments', $payload)->assertStatus(409);
        $this->signInPortal($admin)->postJson('/api/admin/treasury/variance-adjustments', [
            ...$payload,
            'count_id' => $newCount->json('data.count.id'),
            'reason' => 'Latest count variance',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.adjustment.site_balance_after', '80.00');
        $counts = $this->signInPortal($admin)->getJson('/api/admin/treasury/counts?store_id='.$branch->id)
            ->assertOk()->json('data.counts');
        $this->assertCount(2, $counts);
    }

    public function test_admin_reverses_a_site_withdrawal_as_one_notified_and_idempotent_transfer(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-reversal-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-reversal-branch@example.com', 'Reversal Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');
        $withdrawal = $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $siteLeg = TreasuryMovement::query()->where('source_type', 'treasury_withdrawal')
            ->where('store_id', $branch->id)->firstOrFail();
        $payload = [
            'movement_id' => $siteLeg->id,
            'store_expected_balance' => '0.00',
            'management_expected_balance' => '100.00',
            'reason' => 'Withdrawal was entered in error',
            'idempotency_key' => (string) Str::uuid(),
        ];

        $reversal = $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', $payload)->assertCreated();
        $reversalId = $reversal->json('data.reversal.id');
        $reversal->assertJsonPath('data.reversal.original_reference', $withdrawal->json('data.withdrawal.reference'))
            ->assertJsonPath('data.reversal.original_type', 'treasury_withdrawal')
            ->assertJsonPath('data.reversal.store_balance_after', '100.00')
            ->assertJsonPath('data.reversal.management_balance_after', '0.00')
            ->assertJsonPath('data.replayed', false);
        $this->assertSame(5, TreasuryMovement::query()->count());

        $retry = $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', $payload)->assertOk();
        $retry->assertJsonPath('data.reversal.id', $reversalId)->assertJsonPath('data.replayed', true);
        $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', [
            ...$payload,
            'idempotency_key' => (string) Str::uuid(),
        ])->assertStatus(409);
        $this->assertSame('0.00', $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()
            ->json('data.management.balance'));

        $siteStatement = $this->signInPortal($branchManager)->getJson('/api/store-manager/treasury?date=2026-12-03')->assertOk();
        $siteStatement->assertJsonPath('data.calculated_balance', '100.00')
            ->assertJsonPath('data.movements.2.source_type', 'treasury_movement_reversal');
        $this->assertDatabaseHas('system_notifications', [
            'audience' => 'store-manager',
            'store_id' => $branch->id,
            'title' => 'عكس حركة خزينة الإدارة',
        ]);
    }

    public function test_reversed_variance_adjustment_can_be_reposted_for_the_same_latest_count(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-variance-repost-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-variance-repost-branch@example.com', 'Reposted Variance Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');
        $count = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', [
            'store_id' => $branch->id,
            'actual_amount' => '70.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $countId = $count->json('data.count.id');
        $firstAdjustment = $this->signInPortal($admin)->postJson('/api/admin/treasury/variance-adjustments', [
            'count_id' => $countId,
            'expected_balance' => '100.00',
            'reason' => 'First variance review',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $adjustmentMovement = TreasuryMovement::query()->where('source_type', 'treasury_variance_adjustment')->firstOrFail();

        $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', [
            'movement_id' => $adjustmentMovement->id,
            'store_expected_balance' => '70.00',
            'reason' => 'First adjustment needs correction',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.reversal.store_balance_after', '100.00');

        $secondAdjustment = $this->signInPortal($admin)->postJson('/api/admin/treasury/variance-adjustments', [
            'count_id' => $countId,
            'expected_balance' => '100.00',
            'reason' => 'Corrected variance review',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.adjustment.site_balance_after', '70.00');

        $this->assertNotSame($firstAdjustment->json('data.adjustment.id'), $secondAdjustment->json('data.adjustment.id'));
        $this->assertDatabaseHas('treasury_cash_counts', [
            'id' => $countId,
            'actual_amount' => '70.00',
            'calculated_amount' => '100.00',
            'variance_amount' => '-30.00',
        ]);
        $this->assertSame(2, TreasuryMovement::query()->where('source_type', 'treasury_variance_adjustment')->count());
        $this->assertNotSame($firstAdjustment->json('data.adjustment.reference'), $secondAdjustment->json('data.adjustment.reference'));
        $this->assertSame(1, TreasuryMovement::query()->where('source_type', 'treasury_movement_reversal')->count(), 'The first adjustment and its reversal stay in the ledger.');

        $secondMovement = TreasuryMovement::query()->where('source_type', 'treasury_variance_adjustment')
            ->where('source_id', $secondAdjustment->json('data.adjustment.id'))->firstOrFail();
        $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', [
            'movement_id' => $secondMovement->id,
            'store_expected_balance' => '70.00',
            'reason' => 'Second adjustment needs correction',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $this->travel(1)->minutes();
        $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', [
            'store_id' => $branch->id,
            'actual_amount' => '100.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();

        $this->signInPortal($admin)->postJson('/api/admin/treasury/variance-adjustments', [
            'count_id' => $countId,
            'expected_balance' => '100.00',
            'reason' => 'Superseded count review',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertStatus(409);
    }

    public function test_management_view_exposes_an_earlier_days_active_adjustment_so_it_can_be_reversed(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-variance-earlier-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-variance-earlier-branch@example.com', 'Earlier Adjustment Branch');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');
        $count = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', [
            'store_id' => $branch->id,
            'actual_amount' => '70.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $adjustment = $this->signInPortal($admin)->postJson('/api/admin/treasury/variance-adjustments', [
            'count_id' => $count->json('data.count.id'),
            'expected_balance' => '100.00',
            'reason' => 'Shortage approved two days ago',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();

        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $site = collect($this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()->json('data.sites'))
            ->firstWhere('store.id', $branch->id);
        $active = $site['latest_count']['adjustment'];
        $this->assertSame($adjustment->json('data.adjustment.id'), $active['id']);
        $this->assertSame($adjustment->json('data.adjustment.reference'), $active['reference']);
        $this->assertSame($adjustment->json('data.adjustment.reference'), $site['latest_count']['adjustment_reference']);
        $this->assertSame('-30.00', $active['variance_amount']);
        $this->assertSame('Shortage approved two days ago', $active['reason']);
        $this->assertStringStartsWith('2026-12-01', $active['posted_at']);
        $this->assertSame('70.00', $site['balance']);

        $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', [
            'movement_id' => $active['movement_id'],
            'store_expected_balance' => $site['balance'],
            'reason' => 'Missing cash found in the safe',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()
            ->assertJsonPath('data.reversal.original_reference', $active['reference'])
            ->assertJsonPath('data.reversal.store_balance_after', '100.00');

        $site = collect($this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()->json('data.sites'))
            ->firstWhere('store.id', $branch->id);
        $this->assertNull($site['latest_count']['adjustment']);
        $this->assertNull($site['latest_count']['adjustment_reference']);
        $this->assertSame('-30.00', $site['latest_count']['variance_amount'], 'The count stays as the audit record and its variance reopens.');
    }

    public function test_reversal_rejects_insufficient_management_or_site_cash_without_partial_movements(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-reversal-funds-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-reversal-funds-branch@example.com', 'Reversal Funds Branch');
        $this->recordManagementMovement($admin, 'management_opening', 1, '200.00');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

        $withdrawal = $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [
            'amount' => '250.00',
            'category' => 'salaries',
            'expected_balance' => '300.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();

        $withdrawalLeg = TreasuryMovement::query()->where('source_type', 'treasury_withdrawal')->where('store_id', $branch->id)->firstOrFail();
        $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', [
            'movement_id' => $withdrawalLeg->id,
            'store_expected_balance' => '0.00',
            'management_expected_balance' => '50.00',
            'reason' => 'Cannot refund cash no longer held',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertUnprocessable();

        $funding = $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [
            'store_id' => $branch->id,
            'amount' => '40.00',
            'management_expected_balance' => '50.00',
            'store_expected_balance' => '0.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $this->recordStoreMovement($branch, $branchManager, 'store_expense', 2, '-35.00');
        $fundingLeg = TreasuryMovement::query()->where('source_type', 'site_cash_funding')
            ->where('management_treasury_id', 1)->firstOrFail();

        $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', [
            'movement_id' => $fundingLeg->id,
            'store_expected_balance' => '5.00',
            'management_expected_balance' => '10.00',
            'reason' => 'Cannot recall cash already spent at the site',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertUnprocessable();

        $this->assertSame(8, TreasuryMovement::query()->count());
        $this->assertSame(0, DB::table('treasury_movement_reversals')->count());
        $this->assertSame(1, $withdrawal->json('data.withdrawal.id'));
        $this->assertSame(1, $funding->json('data.funding.id'));
    }

    public function test_reversals_of_management_spending_and_deposit_are_single_account_movements(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-reversal-management-admin@example.com');
        $this->recordManagementMovement($admin, 'management_opening', 1, '100.00');

        $spending = $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [
            'amount' => '30.00',
            'category' => 'general_admin',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $spendingMovement = TreasuryMovement::query()->where('source_type', 'management_treasury_spending')->firstOrFail();
        $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', [
            'movement_id' => $spendingMovement->id,
            'management_expected_balance' => '70.00',
            'reason' => 'Spending was duplicated in the register',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.reversal.management_balance_after', '100.00');

        $deposit = $this->signInPortal($admin)->postJson('/api/admin/treasury/deposits', [
            'amount' => '10.00',
            'expected_balance' => '100.00',
            'note' => 'Cash received back',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $depositMovement = TreasuryMovement::query()->where('source_type', 'management_treasury_deposit')->firstOrFail();
        $this->signInPortal($admin)->postJson('/api/admin/treasury/reversals', [
            'movement_id' => $depositMovement->id,
            'management_expected_balance' => '110.00',
            'reason' => 'Deposit was entered under the wrong account',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.reversal.management_balance_after', '100.00');

        $management = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk();
        $management->assertJsonPath('data.management.balance', '100.00');
        $this->assertSame(0, TreasuryMovement::query()->whereNotNull('store_id')->count());
        $this->assertSame(2, collect($management->json('data.movements'))->where('type', 'movement_reversal')->count());
        $this->assertSame(1, $spending->json('data.spending.id'));
        $this->assertSame(1, $deposit->json('data.deposit.id'));
    }

    private function createOnlineManager(Store $onlineStore): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'phone' => '0999000199',
            'email' => 'treasury-operations-online-manager@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $manager = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        $onlineStore->forceFill(['store_manager_id' => $manager->id])->save();

        return $user;
    }

    private function recordManagementMovement(User $actor, string $type, int $sourceId, string $amount): void
    {
        TreasuryMovement::query()->create([
            'management_treasury_id' => 1,
            'movement_type' => $type,
            'source_type' => 'treasury_management_test',
            'source_id' => $sourceId,
            'signed_amount' => $amount,
            'recorded_by_user_id' => $actor->id,
            'posted_at' => now(),
        ]);
    }

    private function recordStoreMovement(Store $store, User $actor, string $type, int $sourceId, string $amount): void
    {
        TreasuryMovement::query()->create([
            'store_id' => $store->id,
            'movement_type' => $type,
            'source_type' => 'treasury_management_test',
            'source_id' => $sourceId,
            'signed_amount' => $amount,
            'recorded_by_user_id' => $actor->id,
            'posted_at' => now(),
        ]);
    }
}
