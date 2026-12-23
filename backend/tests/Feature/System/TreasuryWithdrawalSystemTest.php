<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\SystemNotification;
use App\Models\TreasuryCashCount;
use App\Models\TreasuryMovement;
use App\Models\TreasuryWithdrawal;
use App\Models\User;
use App\Services\treasury\FinancialReportService;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class TreasuryWithdrawalSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_can_view_only_cash_sites_and_the_separate_management_balance(): void
    {
        $admin = $this->createAdmin('treasury-withdrawals-list@example.com');
        [, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-list-branch@example.com', 'Withdrawal Branch');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $online = Store::query()->where('system_key', 'online-store')->firstOrFail();

        $result = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()
            ->assertJsonPath('data.management.balance', '0.00');
        $siteIds = collect($result->json('data.sites'))->pluck('store.id')->all();
        $this->assertEqualsCanonicalizing([$branch->id, $online->id], $siteIds);
        $this->assertNotContains($warehouse->id, $siteIds);
    }

    public function test_only_admin_can_read_or_replay_management_treasury_operations(): void
    {
        $admin = $this->createAdmin('treasury-withdrawals-auth-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-auth-branch@example.com', 'Auth Branch');
        $online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $onlineManager = $this->createOnlineManager($online);
        $this->recordMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

        $countPayload = [
            'store_id' => $branch->id,
            'actual_amount' => '100.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ];
        $count = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', $countPayload)->assertCreated();
        $countId = $count->json('data.count.id');
        $withdrawalPayload = [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '100.00',
            'cash_count_id' => $countId,
            'idempotency_key' => (string) Str::uuid(),
        ];
        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', $withdrawalPayload)->assertCreated();
        $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk();
        $this->signInPortal($admin)->getJson('/api/admin/treasury/counts')->assertOk();
        $this->signInPortal($admin)->getJson("/api/admin/treasury/counts/{$countId}")->assertOk();

        foreach ([$branchManager, $onlineManager] as $unauthorizedActor) {
            $this->signInPortal($unauthorizedActor)->getJson('/api/admin/treasury/management')->assertForbidden();
            $this->signInPortal($unauthorizedActor)->getJson('/api/admin/treasury/counts')->assertForbidden();
            $this->signInPortal($unauthorizedActor)->getJson("/api/admin/treasury/counts/{$countId}")->assertForbidden();
            $this->signInPortal($unauthorizedActor)->postJson('/api/admin/treasury/counts', $countPayload)->assertForbidden();
            $this->signInPortal($unauthorizedActor)->postJson('/api/admin/treasury/withdrawals', $withdrawalPayload)->assertForbidden();
        }

        $this->assertSame(1, TreasuryCashCount::query()->count());
        $this->assertSame(1, TreasuryWithdrawal::query()->count());
        $this->assertSame(3, TreasuryMovement::query()->count());
    }

    public function test_full_withdrawal_uses_persisted_counted_cash_and_idempotent_retry_returns_the_original_transfer(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-02 12:00:00', 'UTC'));
        $admin = $this->createAdmin('treasury-withdrawals-full@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-full-branch@example.com', 'Withdrawal Branch');
        $this->recordMovement($branch, $branchManager, 'opening_balance', 1, '1000.01');

        $countPayload = [
            'store_id' => $branch->id,
            'actual_amount' => '970.00',
            'expected_balance' => '1000.01',
            'idempotency_key' => (string) Str::uuid(),
        ];
        $count = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', $countPayload)->assertCreated();
        $countId = $count->json('data.count.id');
        $payload = [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '1000.01',
            'cash_count_id' => $countId,
            'idempotency_key' => (string) Str::uuid(),
            'note' => 'Cash received at handover',
        ];

        $response = $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', $payload)->assertCreated();
        $withdrawalId = $response->json('data.withdrawal.id');

        $response->assertJsonPath('data.withdrawal.amount', '970.00')
            ->assertJsonPath('data.withdrawal.source_balance_before', '1000.01')
            ->assertJsonPath('data.withdrawal.source_balance_after', '30.01')
            ->assertJsonPath('data.withdrawal.management_balance_after', '970.00')
            ->assertJsonPath('data.withdrawal.count.calculated_amount', '1000.01')
            ->assertJsonPath('data.withdrawal.count.variance_amount', '-30.01');

        $siteTreasury = $this->signInPortal($branchManager)->getJson('/api/store-manager/treasury?date=2026-12-02')->assertOk();
        $siteTreasury->assertJsonPath('data.calculated_balance', '30.01')
            ->assertJsonPath('data.movements.1.type', 'treasury_withdrawal')
            ->assertJsonPath('data.movements.1.signed_amount', '-970.00')
            ->assertJsonPath('data.movements.1.recorded_by', 'Admin User');

        $this->assertDatabaseHas('treasury_movements', [
            'store_id' => $branch->id,
            'management_treasury_id' => null,
            'movement_type' => 'treasury_withdrawal',
            'source_type' => 'treasury_withdrawal',
            'source_id' => $withdrawalId,
            'signed_amount' => '-970.00',
        ]);
        $this->assertDatabaseHas('treasury_movements', [
            'store_id' => null,
            'management_treasury_id' => 1,
            'movement_type' => 'management_treasury_receipt',
            'source_type' => 'treasury_withdrawal',
            'source_id' => $withdrawalId,
            'signed_amount' => '970.00',
        ]);
        $this->assertSame(1, TreasuryCashCount::query()->where('store_id', $branch->id)->count());
        $this->assertDatabaseHas('system_notifications', [
            'audience' => 'admin',
            'title' => 'فرق في عدّ الخزينة',
        ]);
        $notification = SystemNotification::query()->where('audience', 'store-manager')->firstOrFail();
        $this->assertSame('store-manager', $notification->audience);
        $this->assertSame($branch->id, $notification->store_id);
        $this->assertStringContainsString('/store/?page=financial-reports', $notification->link);
        $this->assertStringContainsString('سحب $970 من', $notification->description);
        $movementCount = TreasuryMovement::query()->count();
        $countCount = TreasuryCashCount::query()->count();

        $retry = $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', $payload)->assertOk();
        $retry->assertJsonPath('data.withdrawal.id', $withdrawalId)
            ->assertJsonPath('data.withdrawal.amount', '970.00');
        $this->assertSame($movementCount, TreasuryMovement::query()->count());
        $this->assertSame($countCount, TreasuryCashCount::query()->count());

        $changedPayload = [...$payload, 'note' => 'A different handover'];
        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', $changedPayload)->assertStatus(409);
        $this->assertSame(2, SystemNotification::query()->count());

        $this->recordMovement($branch, $branchManager, 'cash_sale', 99, '970.00');
        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            ...$payload,
            'expected_balance' => '1000.01',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertStatus(409);
        $this->assertSame(2, TreasuryMovement::query()->where('source_type', 'treasury_withdrawal')->count());
    }

    public function test_admin_can_persist_zero_cash_count_without_a_withdrawal_and_replay_it_after_balance_changes(): void
    {
        $admin = $this->createAdmin('treasury-withdrawals-zero-count@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-zero-count-branch@example.com', 'Zero Count Branch');
        $this->recordMovement($branch, $branchManager, 'opening_balance', 1, '100.00');
        $payload = [
            'store_id' => $branch->id,
            'actual_amount' => '0.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ];

        $response = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', $payload)->assertCreated()
            ->assertJsonPath('data.count.actual_amount', '0.00')
            ->assertJsonPath('data.count.calculated_amount', '100.00');
        $countId = $response->json('data.count.id');
        $this->assertDatabaseHas('treasury_cash_counts', ['id' => $countId, 'actual_amount' => '0.00']);
        $this->assertSame(0, TreasuryMovement::query()->where('source_type', 'treasury_withdrawal')->count());

        $this->recordMovement($branch, $branchManager, 'cash_sale', 2, '5.00');
        $retry = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', $payload)->assertOk();
        $retry->assertJsonPath('data.count.id', $countId)
            ->assertJsonPath('data.replayed', true);
        $this->assertSame(1, TreasuryCashCount::query()->where('store_id', $branch->id)->count());

        $changed = [...$payload, 'actual_amount' => '1.00'];
        $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', $changed)->assertStatus(409);
        $this->assertSame(0, TreasuryMovement::query()->where('source_type', 'treasury_withdrawal')->count());
    }

    public function test_admin_count_requires_the_current_ledger_snapshot_and_is_not_available_to_site_managers(): void
    {
        $admin = $this->createAdmin('treasury-withdrawals-count-scope@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-count-scope-branch@example.com', 'Count Scope Branch');
        $this->recordMovement($branch, $branchManager, 'opening_balance', 1, '100.00');
        $payload = [
            'store_id' => $branch->id,
            'actual_amount' => '90.00',
            'expected_balance' => '99.00',
            'idempotency_key' => (string) Str::uuid(),
        ];

        $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', $payload)->assertStatus(409);
        $this->assertSame(0, TreasuryCashCount::query()->count());
        $this->signInPortal($branchManager)->postJson('/api/admin/treasury/counts', [...$payload, 'expected_balance' => '100.00'])
            ->assertForbidden();
        $this->assertSame(0, TreasuryCashCount::query()->count());
    }

    public function test_full_withdrawal_without_a_count_uses_the_expected_ledger_balance(): void
    {
        $admin = $this->createAdmin('treasury-withdrawals-no-count@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-no-count-branch@example.com', 'Uncounted Branch');
        $this->recordMovement($branch, $branchManager, 'opening_balance', 1, '123.45');

        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '123.45',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()
            ->assertJsonPath('data.withdrawal.amount', '123.45')
            ->assertJsonPath('data.withdrawal.source_balance_after', '0.00')
            ->assertJsonPath('data.withdrawal.count', null);

        $this->assertSame(2, TreasuryMovement::query()->where('source_type', 'treasury_withdrawal')->count());
    }

    public function test_saved_count_survives_a_balance_change_before_withdrawal(): void
    {
        $admin = $this->createAdmin('treasury-withdrawals-count-conflict@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-count-conflict-branch@example.com', 'Count Conflict Branch');
        $this->recordMovement($branch, $branchManager, 'opening_balance', 1, '100.00');
        $count = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', [
            'store_id' => $branch->id,
            'actual_amount' => '80.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $this->recordMovement($branch, $branchManager, 'cash_sale', 2, '5.00');

        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '100.00',
            'cash_count_id' => $count->json('data.count.id'),
            'idempotency_key' => (string) Str::uuid(),
        ])->assertStatus(409);

        $this->assertDatabaseHas('treasury_cash_counts', ['id' => $count->json('data.count.id'), 'actual_amount' => '80.00']);
        $this->assertSame(0, TreasuryMovement::query()->where('source_type', 'treasury_withdrawal')->count());
    }

    public function test_full_count_above_book_balance_requires_an_explicit_partial_withdrawal(): void
    {
        $admin = $this->createAdmin('treasury-withdrawals-count-excess@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-count-excess-branch@example.com', 'Count Excess Branch');
        $this->recordMovement($branch, $branchManager, 'opening_balance', 1, '100.00');
        $count = $this->signInPortal($admin)->postJson('/api/admin/treasury/counts', [
            'store_id' => $branch->id,
            'actual_amount' => '120.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $countId = $count->json('data.count.id');

        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '100.00',
            'cash_count_id' => $countId,
            'idempotency_key' => (string) Str::uuid(),
        ])->assertUnprocessable();

        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'partial',
            'amount' => '100.00',
            'expected_balance' => '100.00',
            'cash_count_id' => $countId,
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.withdrawal.amount', '100.00');
    }

    public function test_treasury_movement_database_constraint_requires_exactly_one_owner(): void
    {
        $admin = $this->createAdmin('treasury-withdrawals-owner@example.com');
        [, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-owner-branch@example.com', 'Owner Constraint Branch');

        foreach ([
            ['store_id' => null, 'management_treasury_id' => null],
            ['store_id' => $branch->id, 'management_treasury_id' => 1],
        ] as $owner) {
            try {
                TreasuryMovement::query()->create([
                    ...$owner,
                    'movement_type' => 'invalid_owner_test',
                    'source_type' => 'treasury_withdrawal_test',
                    'source_id' => 1,
                    'signed_amount' => '1.00',
                    'recorded_by_user_id' => $admin->id,
                    'posted_at' => now(),
                ]);
                $this->fail('A movement with invalid ownership was persisted.');
            } catch (QueryException) {
                $this->assertSame(0, TreasuryMovement::query()->count());
            }
        }
    }

    public function test_competing_withdrawals_from_one_snapshot_cannot_overdraw_the_store(): void
    {
        $connectionName = 'treasury_withdrawal_concurrency_probe';
        $originalConnection = DB::getDefaultConnection();
        $databasePath = sys_get_temp_dir().'/treasury-withdrawal-race-'.Str::uuid().'.sqlite';
        $probeConnection = config('database.connections.sqlite');
        $probeConnection['database'] = $databasePath;
        config(["database.connections.{$connectionName}" => $probeConnection]);
        DB::purge($connectionName);
        config(['database.default' => $connectionName]);
        DB::setDefaultConnection($connectionName);

        try {
            Artisan::call('migrate:fresh', [
                '--database' => $connectionName,
                '--force' => true,
                '--no-interaction' => true,
            ]);

            $admin = $this->createAdmin('treasury-withdrawals-race-admin@example.com');
            [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-race-manager@example.com', 'Race Treasury Branch');
            $this->recordMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

            $payloads = array_map(fn (): array => [
                'store_id' => $branch->id,
                'mode' => 'partial',
                'amount' => '80.00',
                'expected_balance' => '100.00',
                'idempotency_key' => (string) Str::uuid(),
            ], [1, 2]);
            $workerPath = base_path('tests/Support/treasury-withdrawal-concurrency-worker.php');
            $workerEnvironment = [
                'APP_ENV' => 'testing',
                'APP_KEY' => (string) config('app.key'),
                'DB_CONNECTION' => 'sqlite',
                'DB_DATABASE' => $databasePath,
                'LOG_CHANNEL' => 'stderr',
            ];
            $workers = array_map(fn (array $payload): Process => new Process([
                PHP_BINARY,
                $workerPath,
                (string) $admin->id,
                json_encode($payload, JSON_THROW_ON_ERROR),
            ], base_path(), $workerEnvironment, null, 30), $payloads);
            foreach ($workers as $worker) {
                $worker->start();
            }
            foreach ($workers as $worker) {
                $worker->wait();
                self::assertSame(0, $worker->getExitCode(), $worker->getErrorOutput());
            }

            $outcomes = array_map(fn (Process $worker): array => json_decode(trim($worker->getOutput()), true, flags: JSON_THROW_ON_ERROR), $workers);
            sort($outcomes);
            self::assertEqualsCanonicalizing(['created', 'conflict'], array_column($outcomes, 'outcome'));
            self::assertSame(1, TreasuryWithdrawal::query()->count());
            $sites = app(FinancialReportService::class)->managementTreasury($admin)['sites'];
            $branchStoreId = $branch->id;
            $branchBalance = collect($sites)->first(fn (array $site): bool => $site['store']['id'] === $branchStoreId)['balance'];
            self::assertSame('20.00', $branchBalance);
            self::assertSame(1, TreasuryMovement::query()->where('movement_type', 'treasury_withdrawal')->count());
            self::assertSame(1, TreasuryMovement::query()->where('management_treasury_id', 1)->count());

            $sameKeyPayload = [
                'store_id' => $branch->id,
                'mode' => 'partial',
                'amount' => '10.00',
                'expected_balance' => '20.00',
                'idempotency_key' => (string) Str::uuid(),
            ];
            $sameKeyWorkers = array_map(fn (): Process => new Process([
                PHP_BINARY,
                $workerPath,
                (string) $admin->id,
                json_encode($sameKeyPayload, JSON_THROW_ON_ERROR),
            ], base_path(), $workerEnvironment, null, 30), [1, 2]);
            foreach ($sameKeyWorkers as $worker) {
                $worker->start();
            }
            foreach ($sameKeyWorkers as $worker) {
                $worker->wait();
                self::assertSame(0, $worker->getExitCode(), $worker->getErrorOutput());
            }

            $sameKeyOutcomes = array_map(fn (Process $worker): array => json_decode(trim($worker->getOutput()), true, flags: JSON_THROW_ON_ERROR), $sameKeyWorkers);
            self::assertSame(['created', 'created'], array_column($sameKeyOutcomes, 'outcome'));
            self::assertEqualsCanonicalizing([false, true], array_column($sameKeyOutcomes, 'replayed'));
            self::assertCount(1, array_unique(array_column($sameKeyOutcomes, 'withdrawal_id')));
            self::assertSame(2, TreasuryWithdrawal::query()->count());
            self::assertSame(2, TreasuryMovement::query()->where('movement_type', 'treasury_withdrawal')->count());
            self::assertSame(2, TreasuryMovement::query()->where('management_treasury_id', 1)->count());
            $sites = app(FinancialReportService::class)->managementTreasury($admin)['sites'];
            $branchBalance = collect($sites)->first(fn (array $site): bool => $site['store']['id'] === $branch->id)['balance'];
            self::assertSame('10.00', $branchBalance);
        } finally {
            DB::disconnect($connectionName);
            DB::purge($connectionName);
            config(['database.default' => $originalConnection]);
            DB::setDefaultConnection($originalConnection);
        }
    }

    public function test_persistently_locked_sqlite_returns_a_retryable_service_error(): void
    {
        $connectionName = 'treasury_withdrawal_busy_probe';
        $lockerConnectionName = 'treasury_withdrawal_busy_locker';
        $originalConnection = DB::getDefaultConnection();
        $databasePath = sys_get_temp_dir().'/treasury-withdrawal-busy-'.Str::uuid().'.sqlite';
        $probeConnection = config('database.connections.sqlite');
        $probeConnection['database'] = $databasePath;
        $probeConnection['busy_timeout'] = 0;
        config(["database.connections.{$connectionName}" => $probeConnection]);
        DB::purge($connectionName);
        config(['database.default' => $connectionName]);
        DB::setDefaultConnection($connectionName);

        try {
            Artisan::call('migrate:fresh', [
                '--database' => $connectionName,
                '--force' => true,
                '--no-interaction' => true,
            ]);

            $admin = $this->createAdmin('treasury-withdrawals-busy-admin@example.com');
            [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-busy-manager@example.com', 'Busy Treasury Branch');
            $this->recordMovement($branch, $branchManager, 'opening_balance', 1, '100.00');

            config(["database.connections.{$lockerConnectionName}" => $probeConnection]);
            DB::purge($lockerConnectionName);
            DB::connection($lockerConnectionName)->beginTransaction();
            DB::connection($lockerConnectionName)->table('stores')->where('id', $branch->id)
                ->update(['updated_at' => DB::raw('updated_at')]);

            $payload = [
                'store_id' => $branch->id,
                'mode' => 'partial',
                'amount' => '10.00',
                'expected_balance' => '100.00',
                'idempotency_key' => (string) Str::uuid(),
            ];
            $workerPath = base_path('tests/Support/treasury-withdrawal-concurrency-worker.php');
            $worker = new Process([
                PHP_BINARY,
                $workerPath,
                (string) $admin->id,
                json_encode($payload, JSON_THROW_ON_ERROR),
            ], base_path(), [
                'APP_ENV' => 'testing',
                'APP_KEY' => (string) config('app.key'),
                'DB_CONNECTION' => 'sqlite',
                'DB_DATABASE' => $databasePath,
                'DB_BUSY_TIMEOUT' => '0',
                'LOG_CHANNEL' => 'stderr',
            ], null, 30);
            $worker->run();

            $this->assertSame(0, $worker->getExitCode(), $worker->getErrorOutput());
            $result = json_decode(trim($worker->getOutput()), true, flags: JSON_THROW_ON_ERROR);
            $this->assertSame('unavailable', $result['outcome']);
            $this->assertSame(503, $result['status']);
            $this->assertSame('1', $result['retry_after']);
            $this->assertSame(0, TreasuryWithdrawal::query()->count());
            $this->assertSame(1, TreasuryMovement::query()->count());
        } finally {
            if (DB::connection($lockerConnectionName)->transactionLevel() > 0) {
                DB::connection($lockerConnectionName)->rollBack();
            }
            DB::disconnect($lockerConnectionName);
            DB::purge($lockerConnectionName);
            DB::disconnect($connectionName);
            DB::purge($connectionName);
            config(['database.default' => $originalConnection]);
            DB::setDefaultConnection($originalConnection);
        }
    }

    public function test_partial_online_cod_withdrawal_rejects_stale_balance_and_other_roles_cannot_manage_it(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-02 12:00:00', 'UTC'));
        $admin = $this->createAdmin('treasury-withdrawals-online@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-withdrawals-online-branch@example.com', 'Withdrawal Branch');
        $online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $onlineUser = $this->createOnlineManager($online);
        $this->recordMovement($online, $admin, 'cod_cash', 2, '500.00');
        $this->recordMovement($branch, $branchManager, 'branch_cash', 3, '75.00');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();

        $payload = [
            'store_id' => $online->id,
            'mode' => 'partial',
            'amount' => '300.00',
            'expected_balance' => '500.00',
            'idempotency_key' => (string) Str::uuid(),
        ];

        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', $payload)->assertCreated()
            ->assertJsonPath('data.withdrawal.source_store.id', $online->id)
            ->assertJsonPath('data.withdrawal.source_balance_after', '200.00')
            ->assertJsonPath('data.withdrawal.management_balance_after', '300.00');
        $onlineTreasury = $this->signInPortal($onlineUser)->getJson('/api/online-manager/treasury?date=2026-12-02')->assertOk();
        $onlineTreasury->assertJsonPath('data.calculated_balance', '200.00')
            ->assertJsonPath('data.movements.1.type', 'treasury_withdrawal')
            ->assertJsonPath('data.movements.1.signed_amount', '-300.00');
        $this->assertDatabaseHas('system_notifications', [
            'audience' => 'online-manager',
            'store_id' => null,
            'title' => 'سحب إلى خزينة الإدارة',
        ]);

        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            ...$payload,
            'amount' => '250.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertStatus(409);
        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            ...$payload,
            'amount' => '201.00',
            'expected_balance' => '200.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertUnprocessable();

        $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            ...$payload,
            'store_id' => $warehouse->id,
            'idempotency_key' => (string) Str::uuid(),
        ])->assertUnprocessable();

        $this->signInPortal($branchManager)->postJson('/api/admin/treasury/withdrawals', $payload)->assertForbidden();
        $this->signInPortal($onlineUser)->postJson('/api/admin/treasury/withdrawals', $payload)->assertForbidden();
    }

    private function createOnlineManager(Store $onlineStore): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'phone' => '0999000099',
            'email' => 'treasury-withdrawals-online-manager@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $manager = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        $onlineStore->forceFill(['store_manager_id' => $manager->id])->save();

        return $user;
    }

    private function recordMovement(Store $store, User $actor, string $type, int $sourceId, string $amount): void
    {
        TreasuryMovement::query()->create([
            'store_id' => $store->id,
            'movement_type' => $type,
            'source_type' => 'treasury_withdrawal_test',
            'source_id' => $sourceId,
            'signed_amount' => $amount,
            'recorded_by_user_id' => $actor->id,
            'posted_at' => now(),
        ]);
    }
}
