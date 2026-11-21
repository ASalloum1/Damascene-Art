<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\CustomerReturnVisit;
use App\Models\Store;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\treasury\BranchSettlementService;
use Illuminate\Database\Seeder;

/** Seeds an independent open shortfall for the Admin dashboard E2E. */
class E2EDashboardSettlementSeeder extends Seeder
{
    public function run(): void
    {
        $branch = Store::query()->where('name', 'Damascene Art Coast')->firstOrFail();
        $onlineManager = User::query()->where('email', 'online.manager@example.com')->firstOrFail();
        $branchManager = User::query()->where('email', 'manager2@example.com')->firstOrFail();
        $customer = Customer::query()->whereHas('user', fn ($query) => $query->where('email', 'customer1@example.com'))->firstOrFail();

        $cart = Cart::query()->updateOrCreate(
            ['order_number' => 'DA-E2E-77-DASHBOARD-SETTLEMENT'],
            [
                'customer_id' => $customer->id,
                'status' => 'completed',
                'payment_method' => 'cash_on_delivery',
                'placed_at' => now(),
                'total_price_before_coupon' => 20,
                'total_price_after_coupon' => 20,
            ],
        );
        $visit = CustomerReturnVisit::query()->updateOrCreate(
            ['cart_id' => $cart->id, 'store_id' => $branch->id],
            [
                'status' => 'confirmed',
                'merchandise_due_amount' => 20,
                'shipping_due_amount' => 0,
                'due_amount' => 20,
                'actual_paid' => 20,
                'created_by_user_id' => $branchManager->id,
                'confirmed_by_user_id' => $branchManager->id,
                'confirmed_at' => now(),
            ],
        );
        TreasuryMovement::query()->updateOrCreate(
            ['source_type' => 'customer_return_visit', 'source_id' => $visit->id, 'movement_type' => 'customer_return_refund'],
            [
                'store_id' => $branch->id,
                'signed_amount' => '-20.00',
                'recorded_by_user_id' => $branchManager->id,
                'posted_at' => $visit->confirmed_at,
            ],
        );

        $settlements = app(BranchSettlementService::class);
        $sent = $settlements->send($onlineManager, [
            'branch_store_id' => $branch->id,
            'amount' => '20.00',
            'idempotency_key' => 'e2e-admin-dashboard-settlement-send',
        ]);
        $settlements->receive($branchManager, (int) $sent['settlement']['id'], [
            'amount' => '16.00',
            'idempotency_key' => 'e2e-admin-dashboard-settlement-receipt',
        ]);
    }
}
