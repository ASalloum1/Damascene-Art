<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\TreasuryMovement;
use App\Models\TreasuryMovementReversal;
use App\Models\TreasuryVarianceAdjustment;
use App\Models\User;
use App\Services\treasury\FinancialReportService;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * Real-process races for #116: each worker runs the service in its own PHP process against a
 * shared file SQLite database, so locking and idempotency are exercised as in production.
 */
class TreasuryCorrectionConcurrencyTest extends TestCase
{
    use CreatesPortalFixtures;

    private string $connectionName = 'treasury_correction_concurrency_probe';

    private string $originalConnection;

    private string $databasePath;

    protected function setUp(): void
    {
        parent::setUp();
        $this->originalConnection = DB::getDefaultConnection();
        $this->databasePath = sys_get_temp_dir().'/treasury-correction-race-'.Str::uuid().'.sqlite';
        $probeConnection = config('database.connections.sqlite');
        $probeConnection['database'] = $this->databasePath;
        config(["database.connections.{$this->connectionName}" => $probeConnection]);
        DB::purge($this->connectionName);
        config(['database.default' => $this->connectionName]);
        DB::setDefaultConnection($this->connectionName);
        Artisan::call('migrate:fresh', ['--database' => $this->connectionName, '--force' => true, '--no-interaction' => true]);
    }

    protected function tearDown(): void
    {
        DB::disconnect($this->connectionName);
        DB::purge($this->connectionName);
        config(['database.default' => $this->originalConnection]);
        DB::setDefaultConnection($this->originalConnection);
        @unlink($this->databasePath);
        parent::tearDown();
    }

    public function test_competing_adjustments_of_one_count_post_exactly_one_and_same_key_replays(): void
    {
        $admin = $this->createAdmin('treasury-correction-race-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-correction-race-branch@example.com', 'Race Variance Branch');
        $this->recordStoreMovement($branch, $branchManager, '100.00');
        $count = app(FinancialReportService::class)->recordManagementCount($admin, [
            'store_id' => $branch->id,
            'actual_amount' => '70.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])['count'];

        $outcomes = $this->race($admin, 'variance-adjustment', array_map(fn (int $index): array => [
            'count_id' => $count['id'],
            'expected_balance' => '100.00',
            'reason' => 'Competing shortage review '.$index,
            'idempotency_key' => (string) Str::uuid(),
        ], [1, 2]));
        $this->assertEqualsCanonicalizing(['created', 'conflict'], array_column($outcomes, 'outcome'));
        $this->assertSame(1, TreasuryVarianceAdjustment::query()->count());
        $this->assertSame('70.00', $this->siteBalance($admin, $branch));

        $adjustmentLeg = TreasuryMovement::query()->where('source_type', 'treasury_variance_adjustment')->firstOrFail();
        $samePayload = [
            'movement_id' => $adjustmentLeg->id,
            'store_expected_balance' => '70.00',
            'reason' => 'Shortage cash recovered',
            'idempotency_key' => (string) Str::uuid(),
        ];
        $replays = $this->race($admin, 'reversal', [$samePayload, $samePayload]);
        $this->assertSame(['created', 'created'], array_column($replays, 'outcome'));
        $this->assertEqualsCanonicalizing([false, true], array_column($replays, 'replayed'));
        $this->assertCount(1, array_unique(array_column($replays, 'record_id')));
        $this->assertSame(1, TreasuryMovementReversal::query()->count());
        $this->assertSame('100.00', $this->siteBalance($admin, $branch));
    }

    public function test_competing_reversals_of_one_withdrawal_post_exactly_one_transfer_back(): void
    {
        $admin = $this->createAdmin('treasury-reversal-race-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-reversal-race-branch@example.com', 'Race Reversal Branch');
        $this->recordStoreMovement($branch, $branchManager, '100.00');
        app(FinancialReportService::class)->withdraw($admin, [
            'store_id' => $branch->id,
            'mode' => 'full',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ]);
        $withdrawalLeg = TreasuryMovement::query()->where('source_type', 'treasury_withdrawal')->whereNotNull('store_id')->firstOrFail();

        $outcomes = $this->race($admin, 'reversal', array_map(fn (int $index): array => [
            'movement_id' => $withdrawalLeg->id,
            'store_expected_balance' => '0.00',
            'management_expected_balance' => '100.00',
            'reason' => 'Competing correction '.$index,
            'idempotency_key' => (string) Str::uuid(),
        ], [1, 2]));
        $this->assertEqualsCanonicalizing(['created', 'conflict'], array_column($outcomes, 'outcome'));
        $this->assertSame(1, TreasuryMovementReversal::query()->count());
        $this->assertSame(2, TreasuryMovement::query()->where('source_type', 'treasury_movement_reversal')->count());
        $this->assertSame('100.00', $this->siteBalance($admin, $branch));
        $this->assertSame('0.00', app(FinancialReportService::class)->managementTreasury($admin)['management']['balance']);
    }

    /**
     * @param  array<int, array<string, mixed>>  $payloads
     * @return array<int, array<string, mixed>>
     */
    private function race(User $admin, string $operation, array $payloads): array
    {
        $workers = array_map(fn (array $payload): Process => new Process([
            PHP_BINARY,
            base_path('tests/Support/treasury-correction-concurrency-worker.php'),
            (string) $admin->id,
            $operation,
            json_encode($payload, JSON_THROW_ON_ERROR),
        ], base_path(), [
            'APP_ENV' => 'testing',
            'APP_KEY' => (string) config('app.key'),
            'DB_CONNECTION' => 'sqlite',
            'DB_DATABASE' => $this->databasePath,
            'LOG_CHANNEL' => 'stderr',
        ], null, 30), $payloads);
        foreach ($workers as $worker) {
            $worker->start();
        }
        foreach ($workers as $worker) {
            $worker->wait();
            $this->assertSame(0, $worker->getExitCode(), $worker->getErrorOutput());
        }

        return array_map(fn (Process $worker): array => json_decode(trim($worker->getOutput()), true, flags: JSON_THROW_ON_ERROR), $workers);
    }

    private function siteBalance(User $admin, Store $store): string
    {
        return collect(app(FinancialReportService::class)->managementTreasury($admin)['sites'])
            ->firstWhere('store.id', $store->id)['balance'];
    }

    private function recordStoreMovement(Store $store, User $actor, string $amount): void
    {
        TreasuryMovement::query()->create([
            'store_id' => $store->id,
            'movement_type' => 'opening_balance',
            'source_type' => 'treasury_correction_race_test',
            'source_id' => 1,
            'signed_amount' => $amount,
            'recorded_by_user_id' => $actor->id,
            'posted_at' => now()->subMinute(),
        ]);
    }
}
