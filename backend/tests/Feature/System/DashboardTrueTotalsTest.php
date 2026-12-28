<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\InStoreSale;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\ProductRequest;
use App\Models\RestockRequest;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #404: a home lists five tasks of a kind, so its counts must come from the server, whole, and the five must
 * be the ones that have waited longest. The day's leading figure is compared at the same clock time.
 */
class DashboardTrueTotalsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const NOON = '2026-12-10 12:00:00';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo($this->at(self::NOON));
    }

    public function test_the_branch_home_counts_every_task_as_its_pages_do_and_lists_the_eight_that_waited_longest(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->systemStore('online-store');
        $pieces = $this->allocations(10, $branch, 'reserved');
        $this->allocations(1, $branch, 'in_transit');
        $incoming = $this->transfers(6, $manager, $online, $branch, 'in_transit');
        $this->transfers(8, $manager, $branch, $online, 'awaiting_sender');
        $short = $this->transfers(9, $manager, $branch, $online, 'shortage');
        // What is short at the branch that sent it is that one's to look for.
        $this->transfers(1, $manager, $online, $branch, 'shortage');

        $home = $this->home($manager, '/api/store-manager/dashboard');

        $this->assertSame([
            'branch_settlements_awaiting_receipt' => 0,
            'outgoing_transfers_awaiting_dispatch' => 8,
            'incoming_transfers_awaiting_receipt' => 6,
            'transfer_shortages_to_follow_up' => 9,
            'order_allocations_awaiting_handoff' => 10,
            'orders_awaiting_handoff' => 10,
        ], $home['counts']);
        $this->assertSame(array_slice($pieces, 0, 8), $this->ids($home, 'order_allocations_awaiting_handoff'));
        $this->assertSame($incoming, $this->ids($home, 'incoming_transfers_awaiting_receipt'));
        $this->assertSame(array_slice($short, 0, 8), $this->ids($home, 'transfer_shortages_to_follow_up'));

        $page = collect($this->signInPortal($manager)->getJson('/api/store-manager/order-fulfillment-tasks')->assertOk()->json('data.tasks'));
        $this->assertSame($page->where('status', 'reserved')->count(), $home['counts']['order_allocations_awaiting_handoff']);

        $oldest = collect($home['tasks'])->firstWhere('key', 'order_allocations_awaiting_handoff');
        $this->assertTrue($this->at(self::NOON)->subDays(10)->equalTo($oldest['since']), $oldest['since']);
        $this->assertSame(1, $oldest['quantity']);
    }

    public function test_the_online_home_counts_shortages_and_only_the_requests_its_review_page_lists(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->systemStore('online-store');
        $manager = $this->createOnlineManager($online);
        $arriving = $this->allocations(6, $branch, 'in_transit');
        $this->allocations(7, $branch, 'received');
        $missing = $this->allocations(2, $branch, 'shortage');
        $request = fn (?int $restock): ProductRequest => ProductRequest::query()->create([
            'type' => $restock ? 'restock' : 'new_product', 'restock_request_id' => $restock, 'status' => 'pending', 'requester_id' => $branchManager->id,
            'requester_name' => 'Branch', 'store_id' => $branch->id, 'quantity' => 3, 'proposal' => ['name' => 'Inlaid Box'],
        ]);
        $request(null);
        $request(RestockRequest::query()->create(['requester_id' => $branchManager->id, 'requester_name' => 'Branch', 'store_id' => $branch->id])->id);

        $home = $this->home($manager, '/api/online-manager/dashboard');

        $this->assertSame([
            'order_shortages_awaiting_decision' => 2,
            'incoming_allocations_awaiting_receipt' => 6,
            'orders_awaiting_receipt' => 6,
            'orders_ready_to_ship' => 7,
            'product_requests_awaiting_review' => 1,
            'branch_settlements_available' => 0,
        ], $home['counts']);
        $this->assertSame($missing, $this->ids($home, 'order_shortages_awaiting_decision'));
        $this->assertSame($arriving, $this->ids($home, 'incoming_allocations_awaiting_receipt'));
        $page = collect($this->signInPortal($manager)->getJson('/api/online-manager/product-requests')->assertOk()->json('data.requests'));
        $this->assertCount($page->where('status', 'pending')->count(), $this->ids($home, 'product_requests_awaiting_review'));
    }

    public function test_the_products_of_one_order_stand_together_on_the_homes_and_count_as_one_order(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->systemStore('online-store');
        $warehouse = $this->systemStore('central-warehouse');
        $homes = [
            [$manager, '/api/store-manager/dashboard', $branch, 'reserved', 'order_allocations_awaiting_handoff', 'orders_awaiting_handoff', 8],
            [$this->createOnlineManager($online), '/api/online-manager/dashboard', $branch, 'in_transit', 'incoming_allocations_awaiting_receipt', 'orders_awaiting_receipt', 8],
            [$this->createAdmin(), '/api/admin/dashboard', $warehouse, 'reserved', 'warehouse_allocations_awaiting_handoff', 'warehouse_orders_awaiting_handoff', 5],
        ];
        foreach ($homes as [$actor, $url, $store, $status, $key, $orders, $listed]) {
            $ids = $this->allocations($listed + 1, $store, $status);
            // The newest two products belong to the order that waited longest and to the last order of the list.
            $first = $this->productOf($ids[0], $store, $status);
            $last = $this->productOf($ids[$listed - 2], $store, $status);

            $home = $this->home($actor, $url);

            $this->assertSame([$ids[0], $first, ...array_slice($ids, 1, $listed - 2), $last], $this->ids($home, $key), $key);
            $this->assertSame([$listed + 3, $listed + 1], [$home['counts'][$key], $home['counts'][$orders]], $key);
        }
    }

    public function test_the_admin_home_counts_every_open_difference_request_and_warehouse_piece(): void
    {
        $admin = $this->createAdmin();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $warehouse = $this->systemStore('central-warehouse');
        $differences = $this->transfers(6, $branchManager, $warehouse, $branch, 'shortage');
        $pieces = $this->allocations(9, $warehouse, 'reserved');
        $product = $this->createLegacyProduct($branch);
        for ($index = 0; $index < 6; $index++) {
            ProductRequest::query()->create([
                'type' => 'restock', 'status' => 'pending', 'requester_id' => $branchManager->id, 'requester_name' => 'Branch',
                'store_id' => $branch->id, 'product_id' => $product->id, 'quantity' => 12,
            ]);
        }

        $home = $this->home($admin, '/api/admin/dashboard');

        $this->assertSame([
            'transfer_differences_awaiting_review' => 6,
            'settlements_with_shortfalls' => 0,
            'cash_count_discrepancies' => 0,
            'product_requests_awaiting_review' => 6,
            'warehouse_allocations_awaiting_handoff' => 9,
            'warehouse_orders_awaiting_handoff' => 9,
        ], $home['counts']);
        $this->assertSame(array_slice($differences, 0, 5), $this->ids($home, 'transfer_differences_awaiting_review'));
        $this->assertSame(array_slice($pieces, 0, 5), $this->ids($home, 'warehouse_allocations_awaiting_handoff'));
        $this->assertSame('Inlaid Box', collect($home['tasks'])->firstWhere('key', 'warehouse_allocations_awaiting_handoff')['product_name']);
        $request = collect($home['tasks'])->firstWhere('key', 'product_requests_awaiting_review');
        $this->assertSame([$product->name, 12], [$request['ar']['title'], $request['quantity']], 'A restock request says its product, not only its number.');
    }

    public function test_a_restock_request_is_one_task_on_the_admin_home_whatever_its_number_of_products(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $row = ['type' => 'restock', 'status' => 'pending', 'requester_id' => $branchManager->id, 'requester_name' => 'Branch', 'store_id' => $branch->id];
        $refill = fn (int ...$quantities): int => tap(
            RestockRequest::query()->create(['requester_id' => $branchManager->id, 'requester_name' => 'Branch', 'store_id' => $branch->id])->id,
            fn (int $id) => array_map(fn (int $quantity) => ProductRequest::query()->create([
                ...$row, 'restock_request_id' => $id, 'product_id' => $this->createLegacyProduct($branch)->id, 'quantity' => $quantity,
            ]), $quantities),
        );
        // Seven things to review; the page's five oldest stand on the home, the first with all of its products.
        $first = $refill(4, 5, 6);
        foreach (range(1, 6) as $quantity) {
            $refill($quantity);
        }

        $home = $this->home($this->createAdmin(), '/api/admin/dashboard');
        $tasks = collect($home['tasks'])->where('key', 'product_requests_awaiting_review')->values();

        $this->assertSame(7, $home['counts']['product_requests_awaiting_review']);
        $this->assertCount(5, $tasks);
        $this->assertSame(["restock-$first", 15, 3], [$tasks[0]['options']['requestId'], $tasks[0]['quantity'], $tasks[0]['action_payload']['products_count']]);
        $this->assertSame([1, 1, 1, 1], $tasks->skip(1)->pluck('action_payload.products_count')->all());
        $this->assertCount(5, $tasks->pluck('ref')->unique(), 'No number stands twice.');
    }

    public function test_a_request_has_the_number_of_its_page_on_the_homes_and_its_link_opens_it_there(): void
    {
        $admin = $this->createAdmin();
        $onlineManager = $this->createOnlineManager($this->systemStore('online-store'));
        [$branchManager, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($branch);
        $row = ['status' => 'pending', 'requester_id' => $branchManager->id, 'requester_name' => 'Branch', 'store_id' => $branch->id, 'product_id' => $product->id, 'quantity' => 2];
        ProductRequest::query()->create(['type' => 'addition', ...$row]);
        $refill = RestockRequest::query()->create(['requester_id' => $branchManager->id, 'requester_name' => 'Branch', 'store_id' => $branch->id]);
        ProductRequest::query()->create(['type' => 'restock', 'restock_request_id' => $refill->id, ...$row]);

        foreach ([[$admin, 'admin', 2], [$onlineManager, 'online-manager', 1]] as [$actor, $area, $count]) {
            $tasks = collect($this->home($actor, "/api/$area/dashboard")['tasks'])->where('key', 'product_requests_awaiting_review');
            $listed = collect($this->signInPortal($actor)->getJson("/api/$area/product-requests")->assertOk()->json('data.requests'));
            $this->assertCount($count, $tasks, $area);
            foreach ($tasks as $task) {
                $request = $listed->firstWhere('id', $task['options']['requestId']);
                $this->assertNotNull($request, "$area: the link names a request that its page lists.");
                $this->assertSame($request['number'], $task['ref'], $area);
            }
        }
    }

    public function test_todays_sales_are_compared_with_the_same_weekday_last_week_at_the_same_clock_time(): void
    {
        $admin = $this->createAdmin();
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->systemStore('online-store');
        $onlineManager = $this->createOnlineManager($online);
        $this->sale($branch, '100.00', '2026-12-10 09:30:00');
        $this->sale($branch, '50.10', '2026-12-10 11:59:00');
        $this->refund($branch, 'pos_return_refund', '-20.05', '2026-12-10 11:00:00');
        $this->order('400.00', '2026-12-10 08:15:00');
        $this->order('999.00', '2026-12-10 08:20:00', 'cancelled');
        $this->refund($online, 'customer_return_refund', '-30.00', '2026-12-10 10:00:00');
        // A return that the branch pays for an online order is the branch's cash and the online store's sales (#50).
        $this->refund($branch, 'customer_return_refund', '-70.00', '2026-12-10 10:00:00');
        $this->sale($branch, '80.00', '2026-12-03 10:00:00');
        $this->sale($branch, '500.00', '2026-12-03 12:00:01');
        $this->order('200.00', '2026-12-03 12:00:00');
        $this->sale($branch, '7000.00', '2026-12-02 10:00:00');

        $pace = $this->home($admin, '/api/admin/dashboard')['sales_pace'];
        $this->assertSame(['430.05', '2026-12-03', '280.00', '780.00'], [
            $pace['today_amount'], $pace['last_week_date'], $pace['last_week_same_time'], $pace['last_week_amount'],
        ]);
        $this->assertCount(13, $pace['today_hours'], 'The hours of today that have begun.');
        $this->assertCount(24, $pace['last_week_hours']);
        $this->assertSame(['400.00', '500.00', '400.00', '430.05', '430.05'], array_slice($pace['today_hours'], 8));
        $this->assertSame(['80.00', '80.00', '780.00'], array_slice($pace['last_week_hours'], 10, 3));
        $totals = $this->home($admin, '/api/admin/dashboard')['totals'];
        $this->assertSame([$pace['today_amount'], '300.00'], [$totals['combined_sales'], $totals['online_net_sales']]);
        $report = $this->getJson('/api/admin/reports/financial?from=2026-12-10&to=2026-12-10')->assertOk()->json('data.sales_by_channel');
        $this->assertEquals(430.05, $report['online']['net_amount'] + $report['in_store']['net_amount'], 'The home and the report it opens say one number.');

        $branchPace = $this->home($manager, '/api/store-manager/dashboard')['sales_pace'];
        $this->assertSame(['130.05', '80.00'], [$branchPace['today_amount'], $branchPace['last_week_same_time']]);
        $onlineHome = $this->home($onlineManager, '/api/online-manager/dashboard');
        $this->assertSame(['300.00', '200.00'], [$onlineHome['sales_pace']['today_amount'], $onlineHome['sales_pace']['last_week_same_time']]);
        $this->assertSame($onlineHome['site']['sales']['net_sales'], $onlineHome['sales_pace']['today_amount']);
    }

    public function test_the_admin_is_asked_about_a_count_that_was_off_and_not_about_the_sales_after_a_matching_one(): void
    {
        $admin = $this->createAdmin();
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $count = fn (string $actual) => $this->signInPortal($manager)
            ->postJson('/api/store-manager/treasury/counts', ['actual_amount' => $actual, 'expected_balance' => '500.00'])->assertCreated();
        $task = fn () => collect($this->home($admin, '/api/admin/dashboard')['tasks'])->firstWhere('key', 'cash_count_discrepancies');
        $status = fn () => collect($this->home($admin, '/api/admin/dashboard')['sites'])->firstWhere('store_id', $branch->id)['cash_count_status'];

        $this->cash($branch, '500.00', '2026-12-10 08:00:00');
        $count('500.00');
        $this->travel(1)->minutes();
        $this->cash($branch, '45.00', '2026-12-10 12:00:30');
        $this->assertSame(['stale', '0.00', '45.00', false], [$status()['state'], $status()['variance_at_count'], $status()['change_since_count'], $status()['has_alert']]);
        $this->assertNull($task());

        $this->travel(1)->minutes();
        $this->signInPortal($manager)
            ->postJson('/api/store-manager/treasury/counts', ['actual_amount' => '535.00', 'expected_balance' => '545.00'])->assertCreated();
        $this->travel(1)->minutes();
        $this->cash($branch, '20.00', '2026-12-10 12:02:30');
        $this->assertSame(['stale', '-10.00', '20.00', true], [$status()['state'], $status()['variance_at_count'], $status()['change_since_count'], $status()['has_alert']]);
        $this->assertStringStartsWith('نقص $10 في العدّ الفعلي', $task()['ar']['title']);
        $this->assertStringContainsString('الرصيد المحسوب $545 · المعدود فعلياً $535', $task()['ar']['subtitle']);
    }

    /** @return array<string, mixed> */
    private function home(User $actor, string $url): array
    {
        return $this->signInPortal($actor)->getJson($url)->assertOk()->json('data.workbench');
    }

    /**
     * @param  array<string, mixed>  $home
     * @return list<int>
     */
    private function ids(array $home, string $key): array
    {
        return collect($home['tasks'])->where('key', $key)->pluck('item_id')->all();
    }

    private function at(string $siteTime): CarbonImmutable
    {
        return CarbonImmutable::parse($siteTime, BusinessDay::timezone())->utc();
    }

    private function systemStore(string $key): Store
    {
        return Store::query()->where('system_key', $key)->firstOrFail();
    }

    /** @return list<int> the oldest first */
    private function transfers(int $count, User $actor, Store $from, Store $to, string $status): array
    {
        $product = $this->createLegacyProduct($from);

        return array_map(fn (): int => StockTransfer::query()->create([
            'from_store_id' => $from->id, 'to_store_id' => $to->id, 'product_id' => $product->id, 'product_name' => $product->name,
            'quantity' => 2, 'received_quantity' => $status === 'shortage' ? 1 : 0, 'status' => $status, 'created_by_user_id' => $actor->id,
        ])->id, range(1, $count));
    }

    /** @return list<int> the longest waiting first, one a day until yesterday; made in the other order, so their numbers say nothing about it */
    private function allocations(int $count, Store $from, string $status): array
    {
        $ids = [];
        for ($days = 1; $days <= $count; $days++) {
            $time = $this->at(self::NOON)->subDays($days);
            $line = ProductCart::query()->create([
                'cart_id' => $this->order('10.00', null)->id, 'count' => 1, 'sum_price' => '10.00', 'product_snapshot' => ['name' => 'Inlaid Box'],
            ]);
            $allocation = OrderItemAllocation::query()->create([
                'product_cart_id' => $line->id, 'store_id' => $from->id, 'quantity' => 1, 'stock_type' => 'location', 'fulfillment_status' => $status,
            ]);
            $allocation->forceFill(['created_at' => $time, 'updated_at' => $time])->saveQuietly();
            array_unshift($ids, $allocation->id);
        }

        return $ids;
    }

    /** @return int one more product of the same order, reserved just now */
    private function productOf(int $allocationId, Store $from, string $status): int
    {
        $line = ProductCart::query()->create([
            'cart_id' => OrderItemAllocation::query()->findOrFail($allocationId)->productCart->cart_id, 'count' => 1, 'sum_price' => '10.00', 'product_snapshot' => ['name' => 'Carved Tray'],
        ]);

        return OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id, 'store_id' => $from->id, 'quantity' => 1, 'stock_type' => 'location', 'fulfillment_status' => $status,
        ])->id;
    }

    private function order(string $total, ?string $siteTime, string $status = 'processing'): Cart
    {
        static $number = 0;
        $number++;
        [, $customer] = $this->createCustomer("true-totals-{$number}@example.com");

        return Cart::query()->create([
            'customer_id' => $customer->id, 'status' => $status, 'order_number' => "ORD-TT-{$number}", 'payment_method' => 'cash_on_delivery',
            'total_price_before_coupon' => $total, 'total_price_after_coupon' => $total,
            'placed_at' => $siteTime ? $this->at($siteTime) : $this->at(self::NOON)->subDays(30),
        ]);
    }

    private function sale(Store $branch, string $total, string $siteTime): void
    {
        InStoreSale::query()->create([
            'store_id' => $branch->id, 'confirmed_by_user_id' => $branch->manager->user_id, 'confirmation_key' => uniqid('sale-', true),
            'request_fingerprint' => str_repeat('a', 64), 'subtotal' => $total, 'total' => $total, 'confirmed_at' => $this->at($siteTime),
        ]);
    }

    private function refund(Store $store, string $type, string $amount, string $siteTime): void
    {
        TreasuryMovement::query()->create([
            'store_id' => $store->id, 'movement_type' => $type, 'source_type' => 'true_totals_test', 'source_id' => random_int(1, PHP_INT_MAX),
            'signed_amount' => $amount, 'recorded_by_user_id' => $store->manager->user_id, 'posted_at' => $this->at($siteTime),
        ]);
    }

    private function cash(Store $store, string $amount, string $siteTime): void
    {
        $this->refund($store, 'opening_balance', $amount, $siteTime);
    }

    private function createOnlineManager(Store $online): User
    {
        $user = User::query()->create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'true-totals-online@example.com',
            'password' => 'password123', 'type' => 'online-manager', 'status' => 'active',
        ]);
        $online->update(['store_manager_id' => StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active'])->id]);

        return $user;
    }
}
