<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\CustomerReturnVisit;
use App\Models\Store;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\customers\ShippingQuoteService;
use Illuminate\Database\Seeder;

/**
 * Adds an actual_paid receivable and opening cash for branch settlement E2E.
 * Never invoked by DatabaseSeeder.
 */
class E2EBranchSettlementSeeder extends Seeder
{
    public function run(ShippingQuoteService $quotes): void
    {
        $branch = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $branchManager = User::query()->where('email', 'manager1@example.com')->firstOrFail();
        $customer = Customer::query()->whereHas('user', fn ($query) => $query->where('email', 'customer1@example.com'))->firstOrFail();
        $onlineManager = User::query()->where('email', 'online.manager@example.com')->firstOrFail();

        // Save the original charge on the delivered COD order used for branch refunds.
        $shipping = $customer->carts()->where('status', 'completed')->whereHas('shipping')->oldest('id')->firstOrFail()->shipping;
        $shipping->update(['shipping_fee' => $quotes->fee($shipping->shipping_type, $shipping->country, $shipping->city)]);

        $cart = Cart::query()->updateOrCreate(
            ['order_number' => 'DA-E2E-76-SETTLEMENT'],
            [
                'customer_id' => $customer->id,
                'status' => 'completed',
                'payment_method' => 'cash_on_delivery',
                'placed_at' => now(),
                'total_price_before_coupon' => 300,
                'total_price_after_coupon' => 300,
            ],
        );
        $visit = CustomerReturnVisit::query()->updateOrCreate(
            ['cart_id' => $cart->id, 'store_id' => $branch->id],
            [
                'status' => 'confirmed',
                'merchandise_due_amount' => 300,
                'shipping_due_amount' => 0,
                'due_amount' => 300,
                'actual_paid' => 300,
                'created_by_user_id' => $branchManager->id,
                'confirmed_by_user_id' => $branchManager->id,
                'confirmed_at' => now(),
            ],
        );

        TreasuryMovement::query()->updateOrCreate(
            ['source_type' => 'e2e_branch_settlement_fixture', 'source_id' => $branch->id, 'movement_type' => 'opening_cash'],
            ['store_id' => $branch->id, 'signed_amount' => '500.00', 'recorded_by_user_id' => $branchManager->id, 'posted_at' => now()],
        );
        TreasuryMovement::query()->updateOrCreate(
            ['source_type' => 'e2e_branch_settlement_fixture', 'source_id' => $onlineStore->id, 'movement_type' => 'opening_cash'],
            ['store_id' => $onlineStore->id, 'signed_amount' => '1000.00', 'recorded_by_user_id' => $onlineManager->id, 'posted_at' => now()],
        );
        TreasuryMovement::query()->updateOrCreate(
            ['source_type' => 'customer_return_visit', 'source_id' => $visit->id, 'movement_type' => 'customer_return_refund'],
            ['store_id' => $branch->id, 'signed_amount' => '-300.00', 'recorded_by_user_id' => $branchManager->id, 'posted_at' => $visit->confirmed_at],
        );
    }
}
