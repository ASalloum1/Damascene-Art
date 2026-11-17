<?php

namespace Database\Seeders;

use App\Models\Store;
use App\Models\User;
use App\Services\treasury\BranchSettlementService;
use Illuminate\Database\Seeder;

/** Creates a partial-receipt shortfall for the admin settlement review E2E. */
class E2EBranchSettlementReviewSeeder extends Seeder
{
    public function run(): void
    {
        $this->call(E2EBranchSettlementSeeder::class);

        $branch = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $onlineManager = User::query()->where('email', 'online.manager@example.com')->firstOrFail();
        $branchManager = User::query()->where('email', 'manager1@example.com')->firstOrFail();
        $settlements = app(BranchSettlementService::class);
        $send = $settlements->send($onlineManager, [
            'branch_store_id' => $branch->id,
            'amount' => '200.00',
            'idempotency_key' => 'e2e-admin-settlement-send',
        ]);
        $settlementId = (int) $send['settlement']['id'];

        $settlements->receive($branchManager, $settlementId, [
            'amount' => '180.00',
            'idempotency_key' => 'e2e-admin-settlement-receipt',
        ]);
    }
}
