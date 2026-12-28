<?php

namespace Tests\Feature\System;

use App\Models\BranchSettlement;
use App\Models\BranchSettlementEvent;
use App\Models\Cart;
use App\Models\CustomerReturnVisit;
use App\Models\InStoreSale;
use App\Models\OrderItemAllocation;
use App\Models\ProductCart;
use App\Models\ProductRequest;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\TreasuryCashCount;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\backoffice\ProductRequestService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class RoleDashboardSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_branch_dashboard_shows_only_its_tasks_and_today_cash_activity(): void
    {
        $this->travelTo(Carbon::parse('2026-12-15 22:30:00 UTC'));
        [$manager, , $branch] = $this->createStoreManagerWithStore('branch-one@example.com', 'Branch One');
        [$otherManager, , $otherBranch] = $this->createStoreManagerWithStore('branch-two@example.com', 'Branch Two');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createProduct($branch, 'Mosaic Mirror');
        $otherProduct = $this->createProduct($otherBranch, 'Copper Tray');

        $branchTransfer = StockTransfer::query()->create([
            'from_store_id' => $branch->id,
            'to_store_id' => $onlineStore->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'quantity' => 2,
            'status' => 'awaiting_sender',
            'created_by_user_id' => $manager->id,
        ]);
        $otherTransfer = StockTransfer::query()->create([
            'from_store_id' => $otherBranch->id,
            'to_store_id' => $onlineStore->id,
            'product_id' => $otherProduct->id,
            'product_name' => $otherProduct->name,
            'quantity' => 1,
            'status' => 'awaiting_sender',
            'created_by_user_id' => $otherManager->id,
        ]);

        $this->createSale($branch, $manager->id, '150.00', now());
        $this->createSale($branch, $manager->id, '42.00', Carbon::parse('2026-12-15 20:59:59 UTC'));
        $this->createSale($otherBranch, $otherManager->id, '900.00', now());

        [, $customer] = $this->createCustomer();
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-DASHBOARD-RETURN',
            'payment_method' => 'cash_on_delivery',
            'total_price_before_coupon' => 120,
            'total_price_after_coupon' => 120,
            'placed_at' => now(),
        ]);
        $returnVisit = CustomerReturnVisit::query()->create([
            'cart_id' => $order->id,
            'store_id' => $branch->id,
            'status' => 'confirmed',
            'merchandise_due_amount' => '80.00',
            'shipping_due_amount' => '0.00',
            'due_amount' => '80.00',
            'actual_paid' => '80.00',
            'created_by_user_id' => $manager->id,
            'confirmed_by_user_id' => $manager->id,
            'confirmed_at' => now(),
        ]);

        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'opening_cash',
            'source_type' => 'dashboard_test',
            'source_id' => 1,
            'signed_amount' => '500.00',
            'recorded_by_user_id' => $manager->id,
            'posted_at' => now()->subDays(2),
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'customer_return_refund',
            'source_type' => 'customer_return_visit',
            'source_id' => $returnVisit->id,
            'signed_amount' => '-80.00',
            'recorded_by_user_id' => $manager->id,
            'posted_at' => now(),
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $otherBranch->id,
            'movement_type' => 'opening_cash',
            'source_type' => 'other_dashboard_test',
            'source_id' => 1,
            'signed_amount' => '3000.00',
            'recorded_by_user_id' => $otherManager->id,
            'posted_at' => now(),
        ]);

        $settlement = BranchSettlement::query()->create([
            'online_store_id' => $onlineStore->id,
            'branch_store_id' => $branch->id,
            'sent_amount' => '25.00',
            'sent_by_user_id' => $manager->id,
            'idempotency_key' => 'dashboard-settlement',
            'request_fingerprint' => str_repeat('a', 64),
            'sent_at' => now(),
        ]);

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/dashboard')
            ->assertOk()
            ->assertJsonPath('data.scope', 'branch')
            ->assertJsonPath('data.business_date', '2026-12-16')
            ->assertJsonPath('data.tasks.0.key', 'outgoing_transfers_awaiting_dispatch')
            ->assertJsonPath('data.tasks.0.count', 1)
            ->assertJsonPath('data.tasks.0.destination', 'stock-transfers')
            ->assertJsonPath('data.tasks.0.items.0.id', $branchTransfer->id)
            ->assertJsonPath('data.tasks.0.items.0.reference', $branchTransfer->reference())
            ->assertJsonPath('data.tasks.1.key', 'branch_settlements_awaiting_receipt')
            ->assertJsonPath('data.tasks.1.count', 1)
            ->assertJsonPath('data.tasks.1.destination', 'settlements')
            ->assertJsonPath('data.tasks.1.items.0.reference', $settlement->reference())
            ->assertJsonPath('data.metrics.0.key', 'today_pos_sales')
            ->assertJsonPath('data.metrics.0.amount', 150)
            ->assertJsonPath('data.metrics.0.destination', 'financial-reports')
            ->assertJsonPath('data.metrics.0.options.tab', 'sales')
            ->assertJsonPath('data.metrics.0.options.filters.date', '2026-12-16')
            ->assertJsonMissingPath('data.metrics.0.options.filters.storeId')
            ->assertJsonPath('data.metrics.1.key', 'today_return_refunds')
            ->assertJsonPath('data.metrics.1.amount', 80)
            ->assertJsonPath('data.metrics.2.key', 'current_treasury_balance')
            ->assertJsonPath('data.metrics.2.amount', 420)
            ->assertJsonPath('data.metrics.3.key', 'branch_receivable')
            // «المستحق»: $80 accrued less the $25 settlement still on its way.
            ->assertJsonPath('data.metrics.3.amount', 55)
            ->assertJsonMissing(['reference' => $otherTransfer->reference()])
            ->assertJsonMissing(['amount' => 900])
            ->assertJsonMissing(['amount' => 3000]);
    }

    public function test_store_revenue_counts_only_orders_in_the_site_calendar_month(): void
    {
        $this->travelTo(Carbon::parse('2026-11-30 22:30:00 UTC'));
        $admin = $this->createAdmin();
        [, $customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch);
        foreach ([
            '2026-11-30 20:59:59' => '15.00',
            '2026-11-30 21:00:00' => '40.00',
            '2026-12-31 21:00:00' => '75.00',
        ] as $instant => $amount) {
            $order = $this->createOrder($customer->id, 'completed', 'MONTH-'.(int) $amount, $amount, Carbon::parse($instant, 'UTC'));
            ProductCart::query()->create([
                'cart_id' => $order->id,
                'product_id' => $product->id,
                'count' => 1,
                'sum_price' => $amount,
                // A line's branch is the store its snapshot saved (ADR 0043).
                'product_snapshot' => ['store_id' => $branch->id, 'store' => ['id' => $branch->id, 'name' => $branch->name]],
            ]);
        }

        $this->signInPortal($admin)->getJson('/api/admin/stores/'.$branch->id)
            ->assertOk()
            ->assertJsonPath('data.store.monthly_revenue', 40);
    }

    public function test_business_day_at_month_end_agrees_across_staff_and_analytics(): void
    {
        $this->travelTo(Carbon::parse('2026-11-30 22:30:00 UTC'));
        $admin = $this->createAdmin();
        $online = $this->createOnlineManager();
        $customer = $this->createCustomer('month-end@example.com')[1];
        $this->createOrder($customer->id, 'completed', 'NOVEMBER', '15.00', Carbon::parse('2026-11-30 20:59:59 UTC'));
        $this->createOrder($customer->id, 'completed', 'DECEMBER', '40.00', Carbon::parse('2026-11-30 21:00:00 UTC'));

        $this->signInPortal($admin)->getJson('/api/admin/analytics')->assertOk()
            ->assertJsonPath('data.monthly_revenue.11.month', '2026-12')
            ->assertJsonPath('data.monthly_revenue.11.total', 40)
            ->assertJsonPath('data.monthly_revenue.10.total', 15);
        foreach (['admin' => $admin, 'online-manager' => $online] as $role => $actor) {
            $this->signInPortal($actor)->getJson("/api/{$role}/dashboard")->assertOk()
                ->assertJsonPath('data.business_date', '2026-12-01')
                ->assertJsonPath('data.metrics.0.amount', 40)
                ->assertJsonPath('data.metrics.0.options.filters.date', '2026-12-01');
            $this->getJson("/api/{$role}/reports/financial")->assertOk()
                ->assertJsonPath('data.sales_by_channel.online.sales_amount', '40.00');
        }
    }

    public function test_online_manager_dashboard_shows_online_fulfillment_and_role_scoped_metrics(): void
    {
        $onlineManager = $this->createOnlineManager();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('online-dashboard-branch@example.com', 'Online Dashboard Branch');
        [, , $otherBranch] = $this->createStoreManagerWithStore('online-dashboard-other@example.com', 'Other Dashboard Branch');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        [, $customer] = $this->createCustomer('online-dashboard-customer@example.com');

        $completedOrder = $this->createOrder($customer->id, 'completed', 'ORD-ONLINE-SALES', '250.00', now());
        $this->createOrder($customer->id, 'in-progres', 'ORD-CART-EXCLUDED', '500.00', now());
        $this->createOrder($customer->id, 'cancelled', 'ORD-CANCELLED-EXCLUDED', '125.00', now());
        $incomingOrder = $this->createOrder($customer->id, 'processing', 'ORD-INCOMING-ONLINE', '60.00', now());
        $incomingLine = $this->createOrderLine($incomingOrder->id);
        $incomingAllocation = OrderItemAllocation::query()->create([
            'product_cart_id' => $incomingLine->id,
            'store_id' => $branch->id,
            'quantity' => 1,
            'stock_type' => 'location',
            'fulfillment_status' => 'in_transit',
        ]);

        $readyOrder = $this->createOrder($customer->id, 'processing', 'ORD-READY-ONLINE', '100.00', now());
        $readyLine = $this->createOrderLine($readyOrder->id);
        OrderItemAllocation::query()->create([
            'product_cart_id' => $readyLine->id,
            'store_id' => $onlineStore->id,
            'quantity' => 1,
            'stock_type' => 'location',
            'fulfillment_status' => 'received',
        ]);

        $deliveredAlias = $this->createOrder($customer->id, 'تم التسليم', 'ORD-DELIVERED-ALIAS', '0.00', now()->subDay());
        $deliveredLine = $this->createOrderLine($deliveredAlias->id);
        OrderItemAllocation::query()->create([
            'product_cart_id' => $deliveredLine->id, 'store_id' => $onlineStore->id,
            'quantity' => 1, 'stock_type' => 'location', 'fulfillment_status' => 'received',
        ]);

        $otherIncomingOrder = $this->createOrder($customer->id, 'processing', 'ORD-OTHER-BRANCH', '900.00', now());
        $otherLine = $this->createOrderLine($otherIncomingOrder->id);
        OrderItemAllocation::query()->create([
            'product_cart_id' => $otherLine->id,
            'store_id' => $otherBranch->id,
            'quantity' => 1,
            'stock_type' => 'location',
            'fulfillment_status' => 'reserved',
        ]);

        $this->createOrder($customer->id, 'completed', 'ORD-ONLINE-YESTERDAY', '77.00', now()->subDay());
        CustomerReturnVisit::query()->create([
            'cart_id' => $completedOrder->id,
            'store_id' => $branch->id,
            'status' => 'confirmed',
            'merchandise_due_amount' => '100.00',
            'shipping_due_amount' => '0.00',
            'due_amount' => '100.00',
            'actual_paid' => '100.00',
            'created_by_user_id' => $branchManager->id,
            'confirmed_by_user_id' => $branchManager->id,
            'confirmed_at' => now(),
        ]);
        $otherReturnOrder = $this->createOrder($customer->id, 'completed', 'ORD-OTHER-RETURN', '80.00', now());
        CustomerReturnVisit::query()->create([
            'cart_id' => $otherReturnOrder->id,
            'store_id' => $otherBranch->id,
            'status' => 'confirmed',
            'merchandise_due_amount' => '50.00',
            'shipping_due_amount' => '0.00',
            'due_amount' => '50.00',
            'actual_paid' => '50.00',
            'created_by_user_id' => $branchManager->id,
            'confirmed_by_user_id' => $branchManager->id,
            'confirmed_at' => now(),
        ]);

        TreasuryMovement::query()->create([
            'store_id' => $onlineStore->id,
            'movement_type' => 'opening_cash',
            'source_type' => 'online_dashboard_test',
            'source_id' => 1,
            'signed_amount' => '300.00',
            'recorded_by_user_id' => $onlineManager->id,
            'posted_at' => now()->subDays(2),
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'customer_return_refund',
            'source_type' => 'online_dashboard_refund',
            'source_id' => 1,
            'signed_amount' => '-45.00',
            'recorded_by_user_id' => $branchManager->id,
            'posted_at' => now(),
        ]);

        $this->signInPortal($onlineManager);

        $this->getJson('/api/online-manager/dashboard')
            ->assertOk()
            ->assertJsonPath('data.scope', 'online')
            ->assertJsonPath('data.tasks.0.key', 'incoming_allocations_awaiting_receipt')
            ->assertJsonPath('data.tasks.0.count', 1)
            ->assertJsonPath('data.tasks.0.destination', 'online-orders')
            ->assertJsonPath('data.tasks.0.items.0.id', $incomingAllocation->id)
            ->assertJsonPath('data.tasks.1.key', 'orders_ready_to_ship')
            ->assertJsonPath('data.tasks.1.count', 1)
            ->assertJsonPath('data.tasks.1.items.0.reference', 'ORD-READY-ONLINE')
            ->assertJsonPath('data.metrics.0.key', 'today_online_sales')
            ->assertJsonPath('data.metrics.0.amount', 1390)
            ->assertJsonPath('data.metrics.0.options.tab', 'sales')
            ->assertJsonPath('data.metrics.1.key', 'today_return_refunds')
            ->assertJsonPath('data.metrics.1.amount', 45)
            ->assertJsonPath('data.metrics.2.key', 'current_treasury_balance')
            ->assertJsonPath('data.metrics.2.amount', 300)
            ->assertJsonPath('data.metrics.3.key', 'branch_receivables')
            ->assertJsonPath('data.metrics.3.amount', 150)
            ->assertJsonMissing(['reference' => 'ORD-OTHER-BRANCH'])
            ->assertJsonMissing(['amount' => 900]);
    }

    public function test_the_online_home_asks_only_for_requests_that_its_review_list_holds(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('requests-home@example.com', 'Requests Branch');
        $product = $this->createProduct($branch, 'Mosaic Tray');
        $request = fn (string $type): int => ProductRequest::query()->create([
            'requester_id' => $manager->id, 'requester_name' => 'Requests Manager', 'store_id' => $branch->id,
            'product_id' => $product->id, 'type' => $type, 'status' => 'pending', 'quantity' => 2,
        ])->id;
        $review = [$request('addition'), $request('modification')];
        app(ProductRequestService::class)->submitRestock($manager, $branch, [['product_id' => $product->id, 'quantity' => 2]]);
        $this->signInPortal($this->createOnlineManager());

        $home = collect($this->getJson('/api/online-manager/dashboard')->assertOk()->json('data.workbench.tasks'))
            ->where('key', 'product_requests_awaiting_review')->pluck('item_id');

        $this->assertEqualsCanonicalizing($review, $home->all());
        $this->assertEqualsCanonicalizing($review, array_column($this->getJson('/api/online-manager/product-requests')->assertOk()->json('data.requests'), 'id'));
    }

    public function test_admin_dashboard_prioritizes_global_differences_and_reports_site_metrics(): void
    {
        $admin = $this->createAdmin('role-dashboard-admin@example.com');
        $onlineManager = $this->createOnlineManager();
        [$manager, , $branch] = $this->createStoreManagerWithStore('role-dashboard-admin-branch@example.com', 'Admin Dashboard Branch');
        [$otherManager, , $otherBranch] = $this->createStoreManagerWithStore('role-dashboard-admin-other@example.com', 'Other Admin Branch');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = $this->createProduct($branch, 'Admin Dashboard Mosaic');
        $openDifference = StockTransfer::query()->create([
            'from_store_id' => $branch->id,
            'to_store_id' => $onlineStore->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'quantity' => 3,
            'received_quantity' => 1,
            'status' => 'shortage',
            'created_by_user_id' => $manager->id,
        ]);
        StockTransfer::query()->create([
            'from_store_id' => $otherBranch->id,
            'to_store_id' => $onlineStore->id,
            'product_id' => $product->id,
            'product_name' => $product->name,
            'quantity' => 1,
            'status' => 'in_transit',
            'created_by_user_id' => $otherManager->id,
        ]);

        [, $customer] = $this->createCustomer('role-dashboard-admin-customer@example.com');
        $onlineOrder = $this->createOrder($customer->id, 'completed', 'ORD-ADMIN-ONLINE', '200.00', now());
        $branchReturnOrder = $this->createOrder($customer->id, 'completed', 'ORD-ADMIN-BRANCH-RETURN', '100.00', now());
        $otherReturnOrder = $this->createOrder($customer->id, 'completed', 'ORD-ADMIN-OTHER-RETURN', '80.00', now());
        CustomerReturnVisit::query()->create([
            'cart_id' => $branchReturnOrder->id,
            'store_id' => $branch->id,
            'status' => 'confirmed',
            'merchandise_due_amount' => '100.00',
            'shipping_due_amount' => '0.00',
            'due_amount' => '100.00',
            'actual_paid' => '100.00',
            'created_by_user_id' => $manager->id,
            'confirmed_by_user_id' => $manager->id,
            'confirmed_at' => now(),
        ]);
        CustomerReturnVisit::query()->create([
            'cart_id' => $otherReturnOrder->id,
            'store_id' => $otherBranch->id,
            'status' => 'confirmed',
            'merchandise_due_amount' => '80.00',
            'shipping_due_amount' => '0.00',
            'due_amount' => '80.00',
            'actual_paid' => '80.00',
            'created_by_user_id' => $otherManager->id,
            'confirmed_by_user_id' => $otherManager->id,
            'confirmed_at' => now(),
        ]);

        $shortSettlement = BranchSettlement::query()->create([
            'online_store_id' => $onlineStore->id,
            'branch_store_id' => $branch->id,
            'sent_amount' => '100.00',
            'sent_by_user_id' => $onlineManager->id,
            'idempotency_key' => 'admin-dashboard-settlement',
            'request_fingerprint' => str_repeat('b', 64),
            'sent_at' => now(),
        ]);
        BranchSettlementEvent::query()->create([
            'branch_settlement_id' => $shortSettlement->id,
            'event_type' => 'receipt',
            'amount' => '50.00',
            'recorded_by_user_id' => $manager->id,
            'actual_recipient_user_id' => $manager->id,
            'received_at_store_id' => $branch->id,
            'idempotency_key' => 'admin-dashboard-partial-receipt',
            'request_fingerprint' => str_repeat('c', 64),
        ]);

        $this->createSale($branch, $manager->id, '90.00', now());
        $this->createSale($otherBranch, $otherManager->id, '60.00', now());
        foreach ([[$onlineStore, $onlineManager, '100.00', 'online'], [$branch, $manager, '300.00', 'branch'], [$otherBranch, $otherManager, '700.00', 'other']] as [$store, $recordedBy, $amount, $source]) {
            TreasuryMovement::query()->create([
                'store_id' => $store->id,
                'movement_type' => 'opening_cash',
                'source_type' => 'admin_dashboard_'.$source,
                'source_id' => 1,
                'signed_amount' => $amount,
                'recorded_by_user_id' => $recordedBy->id,
                'posted_at' => now()->subDays(2),
            ]);
        }
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'customer_return_refund',
            'source_type' => 'admin_dashboard_refund',
            'source_id' => 1,
            'signed_amount' => '-20.00',
            'recorded_by_user_id' => $manager->id,
            'posted_at' => now(),
        ]);

        $this->signInPortal($admin);

        $this->getJson('/api/admin/dashboard')
            ->assertOk()
            ->assertJsonPath('data.scope', 'admin')
            ->assertJsonPath('data.tasks.0.key', 'transfer_differences_awaiting_review')
            ->assertJsonPath('data.tasks.0.count', 1)
            ->assertJsonPath('data.tasks.0.items.0.id', $openDifference->id)
            ->assertJsonPath('data.tasks.1.key', 'settlements_with_shortfalls')
            ->assertJsonPath('data.tasks.1.count', 1)
            ->assertJsonPath('data.tasks.1.items.0.id', $shortSettlement->id)
            ->assertJsonPath('data.metrics.0.key', 'today_online_sales')
            ->assertJsonPath('data.metrics.0.amount', 380)
            ->assertJsonPath('data.metrics.0.options.tab', 'sales')
            ->assertJsonPath('data.metrics.1.key', 'today_branch_pos_sales')
            ->assertJsonPath('data.metrics.1.amount', 150)
            ->assertJsonPath('data.metrics.2.key', 'today_return_refunds')
            ->assertJsonPath('data.metrics.2.amount', 20)
            ->assertJsonPath('data.metrics.3.key', 'current_treasury_balance')
            ->assertJsonPath('data.metrics.3.amount', 1080)
            ->assertJsonPath('data.metrics.4.key', 'branch_receivables')
            ->assertJsonPath('data.metrics.4.amount', 130)
            ->assertJsonPath('data.sites.0.store_id', $onlineStore->id)
            ->assertJsonMissing(['reference' => 'ORD-ADMIN-ONLINE']);
    }

    public function test_online_workbench_reconciles_three_sections_with_actual_settlements_and_dynamic_cash_count(): void
    {
        $this->travelTo(Carbon::parse('2026-11-26 14:00:00', config('app.timezone')));

        $onlineManager = $this->createOnlineManager();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('wb-online-branch@example.com', 'Al-Midan Branch');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        [, $customer] = $this->createCustomer('wb-online-customer@example.com');

        // Confirmed online order sales today (separate from ledger movements per ADR 0013)
        $order = $this->createOrder($customer->id, 'completed', 'ORD-WB-ONLINE-1', '1390.00', now()->subHours(2));

        // Branch paid an online return so branch has a $150 receivable on Online
        CustomerReturnVisit::query()->create([
            'cart_id' => $order->id,
            'store_id' => $branch->id,
            'status' => 'confirmed',
            'merchandise_due_amount' => '150.00',
            'shipping_due_amount' => '0.00',
            'due_amount' => '150.00',
            'actual_paid' => '150.00',
            'created_by_user_id' => $branchManager->id,
            'confirmed_by_user_id' => $branchManager->id,
            'confirmed_at' => now()->subHours(2),
        ]);

        // Online opening ledger balance (prior day): $300.00
        TreasuryMovement::query()->create([
            'store_id' => $onlineStore->id,
            'movement_type' => 'opening_cash',
            'source_type' => 'wb_test',
            'source_id' => 1,
            'signed_amount' => '300.00',
            'recorded_by_user_id' => $onlineManager->id,
            'posted_at' => now()->subDay(),
        ]);
        // Today's online recorded cash inflow (+100.00), direct shipping refund (-30.00), expense (-20.00)
        TreasuryMovement::query()->create([
            'store_id' => $onlineStore->id,
            'movement_type' => 'cash_inflow',
            'source_type' => 'wb_test',
            'source_id' => 2,
            'signed_amount' => '100.00',
            'recorded_by_user_id' => $onlineManager->id,
            'posted_at' => now()->subHours(3),
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $onlineStore->id,
            'movement_type' => 'customer_return_refund',
            'source_type' => 'wb_test',
            'source_id' => 3,
            'signed_amount' => '-30.00',
            'recorded_by_user_id' => $onlineManager->id,
            'posted_at' => now()->subHours(2),
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $onlineStore->id,
            'movement_type' => 'store_expense',
            'source_type' => 'wb_test',
            'source_id' => 4,
            'signed_amount' => '-20.00',
            'recorded_by_user_id' => $onlineManager->id,
            'posted_at' => now()->subHour(),
        ]);

        // Actual paid settlement sent today to branch: $50.00 (leaves $100.00 available + $50.00 in transit)
        $this->signInPortal($onlineManager)->postJson('/api/online-manager/settlements', [
            'branch_store_id' => $branch->id,
            'amount' => '50.00',
            'idempotency_key' => 'wb-online-settle-1',
        ])->assertCreated();

        $dashboard = $this->signInPortal($onlineManager)->getJson('/api/online-manager/dashboard')->assertOk();
        $treasury = $this->signInPortal($onlineManager)->getJson('/api/online-manager/treasury?date='.now()->toDateString())->assertOk();

        // Section 1: 300 + 100 - 30 - 20 = 350.00; Section 2: 50.00 paid; Section 3: 300.00 === ledger treasury
        $dashboard
            ->assertJsonPath('data.workbench.site.treasury.opening_balance', '300.00')
            ->assertJsonPath('data.workbench.site.treasury.recorded_cash_inflows', '100.00')
            ->assertJsonPath('data.workbench.site.treasury.direct_shipping_refunds', '30.00')
            ->assertJsonPath('data.workbench.site.treasury.operating_expenses', '20.00')
            ->assertJsonPath('data.workbench.site.treasury.subtotal_before_branch_settlements', '350.00')
            ->assertJsonPath('data.workbench.site.treasury.paid_to_branches_today', '50.00')
            ->assertJsonPath('data.workbench.site.treasury.calculated_balance', $treasury->json('data.calculated_balance'))
            ->assertJsonPath('data.workbench.site.treasury.calculated_balance', '300.00')
            ->assertJsonPath('data.workbench.site.sales.today_sales', '1390.00')
            ->assertJsonPath('data.workbench.site.sales.direct_shipping_refunds', '30.00')
            ->assertJsonPath('data.workbench.site.sales.direct_daily_net_sales', '1360.00')
            ->assertJsonPath('data.workbench.site.treasury.settlement_payments_today.0.amount', '50.00')
            ->assertJsonPath('data.workbench.site.cash_count_status.state', 'none')
            ->assertJsonPath('data.workbench.receivables.0.receivable_amount', '150.00')
            ->assertJsonPath('data.workbench.receivables.0.available_amount', '100.00')
            ->assertJsonPath('data.workbench.receivables.0.in_transit_amount', '50.00');

        // Chronological oldest-to-newest movements
        $movements = $dashboard->json('data.workbench.site.movements');
        $this->assertCount(4, $movements);
        $this->assertSame('cash_inflow', $movements[0]['type']);
        $this->assertSame('branch_settlement_sent', $movements[3]['type']);

        // Save matching cash count ($300.00) -> status becomes matched
        $this->signInPortal($onlineManager)->postJson('/api/online-manager/treasury/counts', [
            'actual_amount' => '300.00',
            'expected_balance' => '300.00',
        ])->assertCreated();

        $afterCount = $this->signInPortal($onlineManager)->getJson('/api/online-manager/dashboard')->assertOk();
        $afterCount
            ->assertJsonPath('data.workbench.site.cash_count_status.state', 'matched')
            ->assertJsonPath('data.workbench.site.cash_count_status.current_diff', '0.00');

        // A new movement arrives later -> status dynamically becomes stale and stale expected_balance is rejected with 409
        $this->travel(1)->minutes();
        TreasuryMovement::query()->create([
            'store_id' => $onlineStore->id,
            'movement_type' => 'store_expense',
            'source_type' => 'wb_test',
            'source_id' => 5,
            'signed_amount' => '-15.00',
            'recorded_by_user_id' => $onlineManager->id,
            'posted_at' => now(),
        ]);

        $afterDrift = $this->signInPortal($onlineManager)->getJson('/api/online-manager/dashboard')->assertOk();
        $afterDrift
            ->assertJsonPath('data.workbench.site.treasury.calculated_balance', '285.00')
            ->assertJsonPath('data.workbench.site.cash_count_status.state', 'stale')
            ->assertJsonPath('data.workbench.site.cash_count_status.current_diff', '15.00');

        $this->signInPortal($onlineManager)->postJson('/api/online-manager/treasury/counts', [
            'actual_amount' => '285.00',
            'expected_balance' => '300.00',
        ])->assertStatus(409);
    }

    public function test_a_disabled_branch_keeps_its_sales_but_leaves_the_admin_treasury(): void
    {
        $this->travelTo(Carbon::parse('2026-11-26 14:00:00', config('app.timezone')));
        $admin = $this->createAdmin('treasury-admin@example.com');
        [$manager, , $branch] = $this->createStoreManagerWithStore('paused@example.com', 'Paused Branch');
        $this->createSale($branch, $manager->id, '22.00', now()->subMinute());
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'opening_cash',
            'source_type' => 'opening_test',
            'source_id' => 1,
            'signed_amount' => '100.00',
            'recorded_by_user_id' => $admin->id,
            'posted_at' => now()->subDay(),
        ]);

        $branch->update(['status' => 'disabled']);
        $dashboard = $this->signInPortal($admin)->getJson('/api/admin/dashboard')->assertOk()
            ->assertJsonPath('data.workbench.totals.branch_pos_sales', '22.00')
            ->assertJsonPath('data.workbench.totals.combined_treasury', '0.00');
        foreach (['data.sites', 'data.workbench.sites'] as $sites) {
            $this->assertNotContains($branch->id, collect($dashboard->json($sites))->pluck('store_id'));
        }

        $branch->update(['status' => 'active']);
        $this->getJson('/api/admin/dashboard')->assertOk()
            ->assertJsonPath('data.workbench.totals.branch_pos_sales', '22.00')
            ->assertJsonPath('data.workbench.totals.combined_treasury', '100.00');
    }

    public function test_branch_three_section_treasury_and_admin_sales_site_scope_exclude_warehouse(): void
    {
        $this->travelTo(Carbon::parse('2026-11-26 14:00:00', config('app.timezone')));

        $admin = $this->createAdmin('wb-admin@example.com');
        $onlineManager = $this->createOnlineManager();
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('wb-branch@example.com', 'Al-Midan Branch');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();

        // Warehouse has a treasury movement that MUST NOT appear in Admin sales-site scope or combined sales treasury
        TreasuryMovement::query()->create([
            'store_id' => $warehouse->id,
            'movement_type' => 'opening_cash',
            'source_type' => 'wb_warehouse_test',
            'source_id' => 1,
            'signed_amount' => '999.00',
            'recorded_by_user_id' => $admin->id,
            'posted_at' => now()->subDay(),
        ]);

        // Branch opening: 500, POS sale: +200, expense: -40, settlement receipt: +60, online return refund: -80 -> 640
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'opening_cash',
            'source_type' => 'wb_branch_test',
            'source_id' => 1,
            'signed_amount' => '500.00',
            'recorded_by_user_id' => $branchManager->id,
            'posted_at' => now()->subDay(),
        ]);
        $this->createSale($branch, $branchManager->id, '200.00', now()->subHours(3));
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'pos_sale',
            'source_type' => 'in_store_sale',
            'source_id' => 1,
            'signed_amount' => '200.00',
            'recorded_by_user_id' => $branchManager->id,
            'posted_at' => now()->subHours(3),
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'store_expense',
            'source_type' => 'store_expense',
            'source_id' => 1,
            'signed_amount' => '-40.00',
            'recorded_by_user_id' => $branchManager->id,
            'posted_at' => now()->subHours(2),
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'branch_settlement_receipt',
            'source_type' => 'branch_settlement_event',
            'source_id' => 1,
            'signed_amount' => '60.00',
            'recorded_by_user_id' => $branchManager->id,
            'posted_at' => now()->subHour(),
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'customer_return_refund',
            'source_type' => 'customer_return',
            'source_id' => 1,
            'signed_amount' => '-80.00',
            'recorded_by_user_id' => $branchManager->id,
            'posted_at' => now()->subMinutes(30),
        ]);

        $branchDash = $this->signInPortal($branchManager)->getJson('/api/store-manager/dashboard')->assertOk();
        $branchDash
            ->assertJsonPath('data.workbench.site.treasury.opening_balance', '500.00')
            ->assertJsonPath('data.workbench.site.treasury.pos_sales', '200.00')
            ->assertJsonPath('data.workbench.site.treasury.pos_returns', '0.00')
            ->assertJsonPath('data.workbench.site.treasury.net_pos_sales', '200.00')
            ->assertJsonPath('data.workbench.site.treasury.operating_expenses', '40.00')
            ->assertJsonPath('data.workbench.site.treasury.branch_subtotal_before_online', '660.00')
            ->assertJsonPath('data.workbench.site.treasury.online_settlements_received', '60.00')
            ->assertJsonPath('data.workbench.site.treasury.online_returns_paid', '80.00')
            ->assertJsonPath('data.workbench.site.treasury.net_online_impact', '-20.00')
            ->assertJsonPath('data.workbench.site.treasury.calculated_balance', '640.00')
            ->assertJsonPath('data.workbench.site.treasury.total_inflows', '260.00')
            ->assertJsonPath('data.workbench.site.treasury.total_outflows', '120.00');

        // Branch saves a cash count with $10 shortage -> Admin sees it as an urgent cash_count intervention
        $this->signInPortal($branchManager)->postJson('/api/store-manager/treasury/counts', [
            'actual_amount' => '630.00',
            'expected_balance' => '640.00',
        ])->assertCreated();

        $adminDash = $this->signInPortal($admin)->getJson('/api/admin/dashboard')->assertOk();
        $siteIds = collect($adminDash->json('data.workbench.sites'))->pluck('store_id')->all();
        $this->assertNotContains($warehouse->id, $siteIds);
        $this->assertContains($branch->id, $siteIds);
        $this->assertSame('640.00', $adminDash->json('data.workbench.totals.combined_treasury'));
        $cashCountTasks = collect($adminDash->json('data.workbench.tasks'))->where('sub_type', 'cash_count')->values();
        $this->assertCount(1, $cashCountTasks);
        $this->assertSame($branch->id, $cashCountTasks[0]['site_id']);
        $this->assertSame('-10.00', $cashCountTasks[0]['action_payload']['diff']);
        $this->assertStringStartsWith('نقص $10 في العدّ الفعلي', $cashCountTasks[0]['ar']['title']);
        $this->assertStringStartsWith('$10 shortage', $cashCountTasks[0]['en']['title']);

        $this->signInPortal($branchManager)->postJson('/api/store-manager/treasury/counts', [
            'actual_amount' => '1650.50',
            'expected_balance' => '640.00',
        ])->assertCreated();
        $updated = $this->signInPortal($admin)->getJson('/api/admin/dashboard')->assertOk();
        $surplus = collect($updated->json('data.workbench.tasks'))->firstWhere('sub_type', 'cash_count');
        $this->assertSame('1010.50', $surplus['action_payload']['diff']);
        $this->assertStringStartsWith('زيادة $1,010.50 في العدّ الفعلي', $surplus['ar']['title']);
        $this->assertStringStartsWith('$1,010.50 surplus', $surplus['en']['title']);

        // Cross-role authorization checks
        $this->signInPortal($branchManager)->getJson('/api/admin/dashboard')->assertStatus(403);
        $this->signInPortal($branchManager)->getJson('/api/online-manager/dashboard')->assertStatus(403);
        $this->signInPortal($onlineManager)->getJson('/api/store-manager/dashboard')->assertStatus(403);
        $this->signInPortal($onlineManager)->getJson('/api/admin/dashboard')->assertStatus(403);
    }

    public function test_workbench_statement_keeps_management_movements_out_of_site_and_online_sections(): void
    {
        $this->travelTo(Carbon::parse('2026-12-03 14:00:00', config('app.timezone')));

        $admin = $this->createAdmin('wb-management-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('wb-management-branch@example.com', 'Management Branch');
        $online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $onlineManager = $this->createOnlineManager($online);

        foreach ([[$branch, $branchManager, '100.00'], [$online, $onlineManager, '50.00']] as [$store, $actor, $amount]) {
            TreasuryMovement::query()->create([
                'store_id' => $store->id,
                'movement_type' => 'opening_cash',
                'source_type' => 'wb_management_test',
                'source_id' => $store->id,
                'signed_amount' => $amount,
                'recorded_by_user_id' => $actor->id,
                'posted_at' => now()->subDay(),
            ]);
        }

        $withdrawal = $this->signInPortal($admin)->postJson('/api/admin/treasury/withdrawals', [
            'store_id' => $branch->id,
            'mode' => 'partial',
            'amount' => '40.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
        $funding = $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [
            'store_id' => $online->id,
            'amount' => '15.00',
            'management_expected_balance' => '40.00',
            'store_expected_balance' => '50.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();

        $branchTreasury = $this->signInPortal($branchManager)->getJson('/api/store-manager/dashboard')->assertOk()->json('data.workbench.site');
        $this->assertSame('0.00', $branchTreasury['treasury']['other_branch_outflows']);
        $this->assertSame('100.00', $branchTreasury['treasury']['branch_subtotal_before_online']);
        $this->assertSame('-40.00', $branchTreasury['treasury']['net_management_impact']);
        $this->assertSame('60.00', $branchTreasury['treasury']['calculated_balance']);
        $this->assertSame('treasury_withdrawal', $branchTreasury['treasury']['management_movements'][0]['type']);
        $this->assertSame($withdrawal->json('data.withdrawal.reference'), $branchTreasury['treasury']['management_movements'][0]['reference']);
        $branchMovement = collect($branchTreasury['movements'])->firstWhere('type', 'treasury_withdrawal');
        $this->assertSame('سحب إلى خزينة الإدارة', $branchMovement['description_ar']);
        $this->assertSame($withdrawal->json('data.withdrawal.reference'), $branchMovement['reference']);
        $this->assertSame($branchMovement['time'], $branchTreasury['treasury']['management_movements'][0]['time']);
        $this->assertSame('17:00', $branchMovement['time']);

        $onlineTreasury = $this->signInPortal($onlineManager)->getJson('/api/online-manager/dashboard')->assertOk()->json('data.workbench.site');
        $this->assertSame('0.00', $onlineTreasury['treasury']['recorded_cash_inflows']);
        $this->assertSame('50.00', $onlineTreasury['treasury']['subtotal_before_branch_settlements']);
        $this->assertSame('15.00', $onlineTreasury['treasury']['net_management_impact']);
        $this->assertSame('65.00', $onlineTreasury['treasury']['calculated_balance']);
        $this->assertSame($funding->json('data.funding.reference'), $onlineTreasury['treasury']['management_movements'][0]['reference']);
        $this->assertSame('تغذية من خزينة الإدارة', collect($onlineTreasury['movements'])->firstWhere('type', 'site_cash_funding')['description_ar']);

        $adminSites = collect($this->signInPortal($admin)->getJson('/api/admin/dashboard')->assertOk()->json('data.workbench.sites'))->keyBy('store_id');
        $this->assertSame('-40.00', $adminSites[$branch->id]['treasury']['net_management_impact']);
        $this->assertSame('15.00', $adminSites[$online->id]['treasury']['net_management_impact']);
    }

    public function test_latest_cash_count_persists_across_midnight_rollover_and_excludes_future_counts(): void
    {
        $tz = config('app.timezone');
        $admin = $this->createAdmin('rollover-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('rollover-branch@example.com', 'Rollover Branch');

        // Day 1 at 23:55: opening cash 500.00 and matching cash count saved.
        $this->travelTo(Carbon::parse('2026-11-26 20:55:00', $tz));
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'opening_cash',
            'source_type' => 'rollover_test',
            'source_id' => 1,
            'signed_amount' => '500.00',
            'recorded_by_user_id' => $branchManager->id,
            'posted_at' => Carbon::parse('2026-11-26 10:00:00', $tz),
        ]);

        $day1Count = $this->signInPortal($branchManager)->postJson('/api/store-manager/treasury/counts', [
            'actual_amount' => '500.00',
            'expected_balance' => '500.00',
        ])->assertCreated()->json('data.count');

        // Insert a future count at 12:00 on Day 2 to verify as_of future exclusion.
        TreasuryCashCount::query()->create([
            'store_id' => $branch->id,
            'counted_by_user_id' => $branchManager->id,
            'actual_amount' => '999.00',
            'calculated_amount' => '500.00',
            'variance_amount' => '499.00',
            'counted_at' => Carbon::parse('2026-11-27 12:00:00', $tz),
        ]);

        // Day 2 at 00:05 (after midnight rollover, no counts yet today):
        $this->travelTo(Carbon::parse('2026-11-26 21:05:00', $tz));

        // Branch workbench retains Day 1 latest_count (excludes future count) and matched status.
        $this->signInPortal($branchManager)->getJson('/api/store-manager/dashboard')
            ->assertOk()
            ->assertJsonPath('data.workbench.business_date', '2026-11-27')
            ->assertJsonPath('data.workbench.site.latest_count.id', $day1Count['id'])
            ->assertJsonPath('data.workbench.site.latest_count.actual_amount', '500.00')
            ->assertJsonPath('data.workbench.site.cash_count_status.state', 'matched')
            ->assertJsonPath('data.workbench.site.cash_count_status.current_diff', '0.00');

        // Admin workbench sees Day 1 latest_count for the branch too.
        $adminDash = $this->signInPortal($admin)->getJson('/api/admin/dashboard')->assertOk();
        $branchSite = collect($adminDash->json('data.workbench.sites'))->firstWhere('store_id', $branch->id);
        $this->assertNotNull($branchSite);
        $this->assertSame($day1Count['id'], $branchSite['latest_count']['id']);
        $this->assertSame('matched', $branchSite['cash_count_status']['state']);

        // Daily treasury endpoint keeps today's counts history empty (excluding future count) while latest_count returns Day 1.
        $this->signInPortal($branchManager)->getJson('/api/store-manager/treasury?date=2026-11-27')
            ->assertOk()
            ->assertJsonCount(0, 'data.counts')
            ->assertJsonPath('data.latest_count.id', $day1Count['id']);

        // Day 2 at 00:10: new expense arrives -> status becomes stale while saved Day 1 variance remains immutable.
        $this->travelTo(Carbon::parse('2026-11-26 21:10:00', $tz));
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'store_expense',
            'source_type' => 'rollover_test',
            'source_id' => 2,
            'signed_amount' => '-20.00',
            'recorded_by_user_id' => $branchManager->id,
            'posted_at' => now(),
        ]);

        $this->signInPortal($branchManager)->getJson('/api/store-manager/dashboard')
            ->assertOk()
            ->assertJsonPath('data.workbench.site.treasury.calculated_balance', '480.00')
            ->assertJsonPath('data.workbench.site.latest_count.id', $day1Count['id'])
            ->assertJsonPath('data.workbench.site.latest_count.variance_amount', '0.00')
            ->assertJsonPath('data.workbench.site.cash_count_status.state', 'stale')
            ->assertJsonPath('data.workbench.site.cash_count_status.current_diff', '20.00');

        // Stale snapshot submission is still rejected with 409.
        $this->signInPortal($branchManager)->postJson('/api/store-manager/treasury/counts', [
            'actual_amount' => '480.00',
            'expected_balance' => '500.00',
        ])->assertStatus(409);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'role-dashboard-online@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }

    private function createOrder(int $customerId, string $status, string $number, string $total, Carbon $placedAt): Cart
    {
        return Cart::query()->create([
            'customer_id' => $customerId,
            'status' => $status,
            'order_number' => $number,
            'payment_method' => 'cash_on_delivery',
            'total_price_before_coupon' => $total,
            'total_price_after_coupon' => $total,
            'placed_at' => $placedAt,
        ]);
    }

    private function createOrderLine(int $cartId): ProductCart
    {
        return ProductCart::query()->create([
            'cart_id' => $cartId,
            'count' => 1,
            'sum_price' => '10.00',
            'product_snapshot' => ['name' => 'Dashboard Task Item'],
        ]);
    }

    private function createSale(Store $store, int $managerId, string $amount, Carbon $confirmedAt): void
    {
        InStoreSale::query()->create([
            'store_id' => $store->id,
            'confirmed_by_user_id' => $managerId,
            'confirmation_key' => (string) Str::uuid(),
            'request_fingerprint' => hash('sha256', $amount.$confirmedAt->timestamp.$store->id),
            'subtotal' => $amount,
            'total' => $amount,
            'confirmed_at' => $confirmedAt,
        ]);
    }
}
