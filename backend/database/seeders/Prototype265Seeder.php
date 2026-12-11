<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\CustomerReturnVisit;
use App\Models\InStoreSale;
use App\Models\Store;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\treasury\BranchSettlementService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Ramsey\Uuid\Uuid;

/**
 * PROTOTYPE ONLY (#265). Remove with the prototype.
 *
 * Two weeks of sales, refunds and branch settlements for the «المبيعات» and
 * «المستحقّات» report variants: in-store sales at both branches, online orders,
 * online refunds paid out at the branches on their refund dates, and settlement
 * payments in every state (received, in transit, an open shortfall, and a
 * shortfall the admin released). Settlements go through BranchSettlementService
 * with the clock moved, so every balance and treasury movement is the real one.
 *
 * Runs after E2EBranchSettlementSeeder in the store-manager E2E stack when
 * PROTOTYPE_265_SEED=1. Staff accounts: UserRoleSeeder (admin, manager1 for
 * Damascene Art Downtown, manager2 for Damascene Art Coast) and
 * E2EOnlineManagerSeeder (the online manager).
 */
class Prototype265Seeder extends Seeder
{
    private const TIMEZONE = 'Asia/Damascus';

    public function run(): void
    {
        $downtown = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $coast = Store::query()->where('name', 'Damascene Art Coast')->firstOrFail();
        $online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $admin = User::query()->where('email', 'admin@example.com')->firstOrFail();
        $manager1 = User::query()->where('email', 'manager1@example.com')->firstOrFail();
        $manager2 = User::query()->where('email', 'manager2@example.com')->firstOrFail();
        $onlineManager = User::query()->where('email', 'online.manager@example.com')->firstOrFail();
        $customers = Customer::query()->orderBy('id')->take(3)->get();

        $now = CarbonImmutable::now(self::TIMEZONE);
        // A past day at a fixed hour, or today shortly before now so "today" rows are never in the future.
        $at = function (int $daysAgo, int $hour, int $minute = 0) use ($now): CarbonImmutable {
            if ($daysAgo === 0) {
                return $now->subMinutes(max(1, 240 - $hour * 10 - $minute))->utc();
            }

            return $now->subDays($daysAgo)->setTime($hour, $minute)->utc();
        };

        foreach ([[$downtown, $manager1, '800.00'], [$coast, $manager2, '600.00'], [$online, $onlineManager, '2500.00']] as [$store, $actor, $amount]) {
            TreasuryMovement::query()->updateOrCreate(
                ['source_type' => 'prototype_265_fixture', 'source_id' => $store->id, 'movement_type' => 'opening_cash'],
                ['store_id' => $store->id, 'signed_amount' => $amount, 'recorded_by_user_id' => $actor->id, 'posted_at' => $at(14, 9)],
            );
        }

        // In-store sales after bargaining: [days ago, hour, total].
        $posSales = [
            [$downtown, $manager1, [[13, 11, 95], [12, 15, 142], [10, 12, 79], [9, 17, 230], [7, 13, 65], [6, 16, 184], [4, 11, 120], [3, 14, 42], [2, 18, 310], [1, 12, 95], [0, 10, 137], [0, 14, 58]]],
            [$coast, $manager2, [[13, 12, 48], [11, 16, 116], [9, 11, 39], [8, 13, 175], [5, 15, 97], [3, 12, 64], [1, 16, 140], [0, 12, 78]]],
        ];
        foreach ($posSales as [$store, $actor, $rows]) {
            foreach ($rows as $index => [$daysAgo, $hour, $total]) {
                $confirmedAt = $at($daysAgo, $hour, 5 + $index);
                $sale = InStoreSale::query()->updateOrCreate(
                    ['store_id' => $store->id, 'confirmation_key' => (string) Uuid::uuid5(Uuid::NAMESPACE_URL, "p265-pos-{$store->id}-{$index}")],
                    [
                        'confirmed_by_user_id' => $actor->id,
                        'request_fingerprint' => hash('sha256', "p265-pos-{$store->id}-{$index}"),
                        'subtotal' => $total,
                        'total' => $total,
                        'confirmed_at' => $confirmedAt,
                    ],
                );
                TreasuryMovement::query()->updateOrCreate(
                    ['source_type' => 'in_store_sale', 'source_id' => $sale->id, 'movement_type' => 'pos_sale'],
                    ['store_id' => $store->id, 'signed_amount' => number_format($total, 2, '.', ''), 'recorded_by_user_id' => $actor->id, 'posted_at' => $confirmedAt],
                );
            }
        }

        // Online orders: [order suffix, days ago, hour, total after coupon].
        $orders = [
            ['01', 13, 10, 185], ['02', 12, 14, 95], ['03', 11, 19, 240], ['04', 10, 9, 120], ['05', 9, 13, 150],
            ['06', 8, 20, 70], ['07', 7, 11, 310], ['08', 6, 15, 85], ['09', 5, 18, 60], ['10', 4, 12, 145],
            ['11', 3, 16, 45], ['12', 2, 10, 210], ['13', 1, 17, 130], ['14', 0, 9, 175], ['15', 0, 13, 66],
        ];
        $carts = [];
        foreach ($orders as $index => [$suffix, $daysAgo, $hour, $total]) {
            $carts[$suffix] = Cart::query()->updateOrCreate(
                ['order_number' => "DA-P265-{$suffix}"],
                [
                    'customer_id' => $customers[$index % max(1, $customers->count())]->id,
                    'status' => 'completed',
                    'payment_method' => 'cash_on_delivery',
                    'placed_at' => $at($daysAgo, $hour),
                    'total_price_before_coupon' => $total,
                    'total_price_after_coupon' => $total,
                ],
            );
        }

        // Online refunds paid at a branch, dated by the refund: [order, branch, manager, days ago, amount].
        $refunds = [
            ['01', $downtown, $manager1, 9, 120], ['03', $coast, $manager2, 8, 150], ['05', $downtown, $manager1, 5, 85],
            ['06', $coast, $manager2, 3, 70], ['08', $downtown, $manager1, 1, 60], ['10', $downtown, $manager1, 0, 45],
        ];
        foreach ($refunds as [$suffix, $branch, $manager, $daysAgo, $amount]) {
            $confirmedAt = $at($daysAgo, 12, 30);
            $visit = CustomerReturnVisit::query()->updateOrCreate(
                ['cart_id' => $carts[$suffix]->id, 'store_id' => $branch->id],
                [
                    'status' => 'confirmed',
                    'merchandise_due_amount' => $amount,
                    'shipping_due_amount' => 0,
                    'due_amount' => $amount,
                    'actual_paid' => $amount,
                    'created_by_user_id' => $manager->id,
                    'confirmed_by_user_id' => $manager->id,
                    'confirmed_at' => $confirmedAt,
                ],
            );
            TreasuryMovement::query()->updateOrCreate(
                ['source_type' => 'customer_return_visit', 'source_id' => $visit->id, 'movement_type' => 'customer_return_refund'],
                ['store_id' => $branch->id, 'signed_amount' => '-'.number_format($amount, 2, '.', ''), 'recorded_by_user_id' => $manager->id, 'posted_at' => $confirmedAt],
            );
        }

        // Settlement cycle through the real service, with the clock moved for each step.
        $settlements = app(BranchSettlementService::class);
        $travel = function (CarbonImmutable $moment): void {
            Carbon::setTestNow($moment);
            CarbonImmutable::setTestNow($moment);
        };
        $send = function (Store $branch, string $amount, string $key, CarbonImmutable $moment) use ($settlements, $onlineManager, $travel): int {
            $travel($moment);

            return (int) $settlements->send($onlineManager, ['branch_store_id' => $branch->id, 'amount' => $amount, 'idempotency_key' => $key])['settlement']['id'];
        };
        $receive = function (User $actor, int $id, string $amount, string $key, CarbonImmutable $moment) use ($settlements, $travel): void {
            $travel($moment);
            $settlements->receive($actor, $id, ['amount' => $amount, 'idempotency_key' => $key]);
        };

        try {
            // Downtown: received in full.
            $s1 = $send($downtown, '200.00', 'p265-s1', $at(8, 10));
            $receive($manager1, $s1, '200.00', 'p265-s1-r', $at(7, 16));
            // Downtown: short by 30, the admin released the 30 that will not arrive.
            $s2 = $send($downtown, '150.00', 'p265-s2', $at(4, 10));
            $receive($manager1, $s2, '120.00', 'p265-s2-r', $at(3, 15));
            $travel($at(2, 11));
            $settlements->releaseShortfall($admin, $s2, ['amount' => '30.00', 'reason' => 'نقص في الظرف أثناء النقل، وثّقه مدير الفرع ولن يصل.', 'idempotency_key' => 'p265-s2-x']);
            // Downtown: short by 20 and still open for follow-up.
            $s3 = $send($downtown, '100.00', 'p265-s3', $at(2, 9));
            $receive($manager1, $s3, '80.00', 'p265-s3-r', $at(1, 14));
            // Downtown: sent today, not yet counted.
            $send($downtown, '50.00', 'p265-s4', $at(0, 8));
            // Coast: received in full, then one more on its way.
            $s5 = $send($coast, '100.00', 'p265-s5', $at(6, 10));
            $receive($manager2, $s5, '100.00', 'p265-s5-r', $at(5, 17));
            $send($coast, '80.00', 'p265-s6', $at(1, 9));
        } finally {
            Carbon::setTestNow();
            CarbonImmutable::setTestNow();
        }
    }
}
