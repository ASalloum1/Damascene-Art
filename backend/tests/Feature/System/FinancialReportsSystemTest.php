<?php

namespace Tests\Feature\System;

use App\Models\BranchSettlement;
use App\Models\BranchSettlementEvent;
use App\Models\Cart;
use App\Models\CustomerReturnVisit;
use App\Models\InStoreSale;
use App\Models\Store;
use App\Models\StoreExpense;
use App\Models\StoreManager;
use App\Models\SystemNotification;
use App\Models\TreasuryCashCount;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorInvoice;
use App\Models\VendorInvoicePayment;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class FinancialReportsSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_online_only_reports_exclude_branch_sale_refunds(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $actor = $this->createOnlineManager($online);
        $this->recordMovement($store, $manager, 'pos_return_refund', 'in_store_sale_return', 10, '-12.50', now()->toDateTimeString());
        $admin = $this->createAdmin();
        $this->signInPortal($admin)->getJson('/api/admin/reports/financial')->assertOk()
            ->assertJsonPath('data.sales_by_channel.in_store.refunds_amount', '12.50');
        $this->getJson('/api/admin/reports/financial?store_id='.$online->id)->assertOk()
            ->assertJsonCount(0, 'data.returns')->assertJsonPath('data.sales_by_channel.in_store.refunds_amount', '0.00');
        $this->signInPortal($actor)->getJson('/api/online-manager/reports/financial')->assertOk()
            ->assertJsonCount(0, 'data.returns')->assertJsonPath('data.sales_by_channel.in_store.refunds_amount', '0.00');
    }

    public function test_business_day_defaults_include_early_sales_and_settlements_in_damascus(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 22:30:00 UTC'));
        [$manager, , $branch] = $this->createStoreManagerWithStore('midnight@example.com', 'Night Branch');
        $online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $sender = $this->createOnlineManager($online);
        InStoreSale::query()->create([
            'store_id' => $branch->id,
            'confirmed_by_user_id' => $manager->id,
            'confirmation_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('a', 64),
            'subtotal' => '42.00',
            'total' => '42.00',
            'confirmed_at' => '2026-12-15 21:30:00',
        ]);
        BranchSettlement::query()->create([
            'online_store_id' => $online->id,
            'branch_store_id' => $branch->id,
            'sent_amount' => '12.00',
            'sent_by_user_id' => $sender->id,
            'idempotency_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('b', 64),
            'sent_at' => '2026-12-15 21:00:00',
        ]);

        $path = '/api/store-manager/reports/financial';
        $this->signInPortal($manager)->getJson($path.'?from=2026-12-16&to=2026-12-16')
            ->assertOk()->assertJsonPath('data.sales_by_channel.in_store.sales_amount', '42.00')
            ->assertJsonPath('data.sales.0.business_date', '2026-12-16')
            ->assertJsonCount(1, 'data.settlements');
        $this->getJson($path)->assertOk()
            ->assertJsonPath('data.period.from', '2026-12-16')
            ->assertJsonPath('data.period.to', '2026-12-16')
            ->assertJsonPath('data.period.today', '2026-12-16')
            ->assertJsonPath('data.period.timezone', 'Asia/Damascus')
            ->assertJsonCount(1, 'data.sales')->assertJsonCount(1, 'data.settlements');
        $this->getJson($path.'?from=2026-12-15&to=2026-12-15')->assertOk()
            ->assertJsonCount(0, 'data.sales')->assertJsonCount(0, 'data.settlements')
            ->assertJsonPath('data.receivables.0.in_transit_amount', '12.00');
        $this->getJson($path.'?from=2026-12-15')->assertUnprocessable();
    }

    public function test_financial_reports_use_sale_totals_and_actual_refund_dates_without_mixing_channels_or_sites(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-18 12:00:00', 'UTC'));

        $admin = $this->createAdmin('financial-reports-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('financial-reports-branch@example.com', 'Financial Reports Branch');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $onlineManager = $this->createOnlineManager($onlineStore);

        $customer = $this->createCustomer('financial-reports-customer@example.com')[1];
        $oldOnlineOrder = $this->createOnlineOrder($customer->id, 'ORD-REPORT-OLD', '400.00', '2026-11-17 20:59:59', 'completed');
        $today = $this->createOnlineOrder($customer->id, 'ORD-REPORT-TODAY', '500.25', '2026-11-17 21:00:00', 'completed');
        $next = $this->createOnlineOrder($customer->id, 'ORD-REPORT-NEXT-DAY', '77.75', '2026-11-18 21:00:00', 'completed');
        $cancelled = $this->createOnlineOrder($customer->id, 'ORD-REPORT-CANCELLED', '30.00', '2026-11-18 10:00:00', 'cancelled');
        $mirror = $this->createProduct($branch);
        $box = $this->createProduct($branch, 'Box');
        foreach ([$oldOnlineOrder, $next, $cancelled] as $excluded) {
            $excluded->productCarts()->create(['product_id' => $box->id, 'count' => 6, 'sum_price' => $excluded->total_price_after_coupon]);
        }
        $today->productCarts()->create(['product_id' => $mirror->id, 'count' => 2, 'sum_price' => '200.25']);
        $today->productCarts()->create(['product_id' => $box->id, 'count' => 3, 'sum_price' => '300.00']);

        $sale = InStoreSale::query()->create([
            'store_id' => $branch->id,
            'confirmed_by_user_id' => $branchManager->id,
            'confirmation_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('a', 64),
            'subtotal' => '100.00',
            'total' => '85.30',
            'confirmed_at' => '2026-11-18 20:59:59',
        ]);
        $sale->items()->create([
            'product_id' => $mirror->id, 'product_name' => $mirror->name, 'quantity' => 2,
            'catalog_unit_price' => '50.00', 'unit_price' => '42.65', 'line_total' => '85.30',
        ]);
        $this->recordMovement($branch, $branchManager, 'pos_sale', 'in_store_sale', $sale->id, '85.30', '2026-11-18 20:59:59');

        $return = CustomerReturnVisit::query()->create([
            'cart_id' => $oldOnlineOrder->id,
            'store_id' => $branch->id,
            'status' => 'confirmed',
            'merchandise_due_amount' => '100.10',
            'shipping_due_amount' => '0.00',
            'due_amount' => '100.10',
            'actual_paid' => '100.10',
            'created_by_user_id' => $branchManager->id,
            'confirmed_by_user_id' => $branchManager->id,
            'confirmed_at' => '2026-11-18 12:00:00',
        ]);
        $this->recordMovement($branch, $branchManager, 'customer_return_refund', 'customer_return', $return->id, '-100.10', '2026-11-18 12:00:00');

        $report = $this->signInPortal($admin)->getJson('/api/admin/reports/financial?from=2026-11-18&to=2026-11-18')
            ->assertOk();

        $this->assertSame('Asia/Damascus', $report->json('data.period.timezone'));
        $report->assertJsonPath('data.sales.0.business_date', '2026-11-18')
            ->assertJsonPath('data.returns.0.business_date', '2026-11-18');
        $this->assertSame('500.25', $report->json('data.sales_by_channel.online.sales_amount'));
        $this->assertSame('100.10', $report->json('data.sales_by_channel.online.refunds_amount'));
        $this->assertSame('400.15', $report->json('data.sales_by_channel.online.net_amount'));
        $this->assertSame('85.30', $report->json('data.sales_by_channel.in_store.sales_amount'));
        $this->assertSame('85.30', $report->json('data.sales_by_channel.in_store.net_amount'));
        $this->assertSame(2, count($report->json('data.sales')));
        // A sale has one number: the one on its receipt.
        $this->assertSame($sale->invoiceNumber(), collect($report->json('data.sales'))->firstWhere('channel', 'in_store')['reference']);
        $this->assertSame(1, count($report->json('data.returns')));
        $this->assertSame($branch->id, $report->json('data.returns.0.store.id'));
        // English pages name the online store and the warehouse by their kind.
        $this->assertSame('physical', $report->json('data.returns.0.store.kind'));
        $this->assertEqualsCanonicalizing(['online', 'physical'], $report->json('data.sales.*.store.kind'));
        $this->assertSame('ORD-REPORT-OLD', $report->json('data.returns.0.order_number'));
        $report->assertJsonPath('data.top_products.0.id', $mirror->id)
            ->assertJsonPath('data.top_products.0.sold_count', 4)
            ->assertJsonPath('data.top_products.1.sold_count', 3);
        $this->getJson('/api/admin/reports/financial?from=2026-11-18&to=2026-11-18&store_id='.$branch->id)
            ->assertOk()->assertJsonCount(1, 'data.top_products')
            ->assertJsonPath('data.top_products.0.sold_count', 2);
        $this->getJson('/api/admin/reports/financial?from=2026-11-19&to=2026-11-19')
            ->assertOk()->assertJsonCount(1, 'data.top_products')
            ->assertJsonPath('data.top_products.0.id', $box->id)
            ->assertJsonPath('data.top_products.0.sold_count', 6);

        $branchReport = $this->signInPortal($branchManager)->getJson('/api/store-manager/reports/financial?from=2026-11-18&to=2026-11-18')
            ->assertOk();
        $this->assertSame('85.30', $branchReport->json('data.sales_by_channel.in_store.sales_amount'));
        $this->assertNull($branchReport->json('data.sales_by_channel.online.sales_amount'));
        $this->assertSame('100.10', $branchReport->json('data.sales_by_channel.online.refunds_amount'));
        $this->assertSame(1, count($branchReport->json('data.sales')));
        $this->assertSame(1, count($branchReport->json('data.returns')));
        $branchReport->assertJsonMissingPath('data.top_products');

        $onlineReport = $this->signInPortal($onlineManager)->getJson('/api/online-manager/reports/financial?from=2026-11-18&to=2026-11-18')
            ->assertOk();
        $this->assertSame('500.25', $onlineReport->json('data.sales_by_channel.online.sales_amount'));
        $this->assertSame('100.10', $onlineReport->json('data.sales_by_channel.online.refunds_amount'));
        $this->assertSame('400.15', $onlineReport->json('data.sales_by_channel.online.net_amount'));
        $this->assertSame(1, count($onlineReport->json('data.sales')));
        $this->assertSame(1, count($onlineReport->json('data.returns')));
    }

    public function test_admin_all_sites_treasury_matches_each_active_site_including_open_branches(): void
    {
        $admin = $this->createAdmin();
        $downtown = Store::create(['name' => 'Damascene Art Downtown', 'status' => 'open']);
        $coast = Store::create(['name' => 'Damascene Art Coast', 'status' => 'active']);
        Store::create(['name' => 'Closed branch', 'status' => 'closed']);
        Store::create(['name' => 'Disabled branch', 'status' => 'disabled']);
        $expected = [
            Store::where('system_key', 'central-warehouse')->firstOrFail(),
            Store::where('system_key', 'online-store')->firstOrFail(),
            $downtown,
            $coast,
        ];
        foreach ($expected as $store) {
            $this->recordMovement($store, $admin, 'opening', 'fixture', $store->id, $store->id.'.50', '2026-11-18 10:00:00');
        }

        $url = '/api/admin/treasury?date=2026-11-18';
        $sites = $this->signInPortal($admin)->getJson($url)->assertOk()->json('data.sites');
        $this->assertEqualsCanonicalizing(array_column($expected, 'id'), data_get($sites, '*.store.id'));
        $this->assertEqualsCanonicalizing(['warehouse', 'online', 'physical', 'physical'], data_get($sites, '*.store.kind'));
        foreach ($sites as $site) {
            // Each site holds only its own fixture movement: its id plus 50 cents.
            $this->assertSame($site['store']['id'].'.50', $site['calculated_balance']);
            $this->getJson($url.'&store_id='.$site['store']['id'])->assertOk()
                ->assertJsonPath('data.calculated_balance', $site['calculated_balance']);
        }
    }

    public function test_daily_treasury_uses_local_half_open_days_and_exact_signed_cents(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-18 12:00:00', 'UTC'));
        [$manager, , $branch] = $this->createStoreManagerWithStore('treasury-day@example.com', 'Treasury Day Branch');
        $this->recordMovement($branch, $manager, 'opening', 'fixture', 1, '1000.01', '2026-11-17 20:59:59');
        $this->recordMovement($branch, $manager, 'cash_sale', 'fixture', 2, '20.02', '2026-11-17 21:00:00');
        $this->recordMovement($branch, $manager, 'expense', 'fixture', 3, '-3.03', '2026-11-18 11:59:59');
        $this->recordMovement($branch, $manager, 'cash_sale', 'fixture', 6, '1.01', '2026-11-18 11:00:00');
        $this->recordMovement($branch, $manager, 'late_sale', 'fixture', 4, '5.05', '2026-11-18 20:59:59');
        $this->recordMovement($branch, $manager, 'next_day_sale', 'fixture', 5, '99.99', '2026-11-18 21:00:00');

        $today = $this->signInPortal($manager)->getJson('/api/store-manager/treasury?date=2026-11-18')->assertOk();
        $this->assertSame('1000.01', $today->json('data.opening_balance'));
        $this->assertSame('Asia/Damascus', $today->json('data.timezone'));
        $this->assertSame('2026-11-18T15:00:00+03:00', $today->json('data.as_of'));
        $this->assertSame('21.03', $today->json('data.incoming_amount'));
        $this->assertSame('3.03', $today->json('data.outgoing_amount'));
        $this->assertSame('1018.01', $today->json('data.calculated_balance'));
        $this->assertCount(3, $today->json('data.movements'));

        $yesterday = $this->signInPortal($manager)->getJson('/api/store-manager/treasury?date=2026-11-17')->assertOk();
        $this->assertSame('0.00', $yesterday->json('data.opening_balance'));
        $this->assertSame('1000.01', $yesterday->json('data.calculated_balance'));
        $this->assertSame('2026-11-17', $yesterday->json('data.date'));
    }

    public function test_actual_cash_count_snapshots_the_balance_and_notifies_admin_only_for_a_variance(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-18 12:00:00', 'UTC'));
        [$manager, , $branch] = $this->createStoreManagerWithStore('treasury-count@example.com', 'Treasury Count Branch');
        $this->recordMovement($branch, $manager, 'cash_sale', 'fixture', 1, '250.35', '2026-11-18 09:00:00');
        $this->recordMovement($branch, $manager, 'expense', 'fixture', 2, '-25.10', '2026-11-18 10:00:00');

        $balance = $this->signInPortal($manager)->getJson('/api/store-manager/treasury?date=2026-11-18')->assertOk();
        $this->assertSame('225.25', $balance->json('data.calculated_balance'));
        $movementCount = TreasuryMovement::query()->count();

        $mismatch = $this->signInPortal($manager)->postJson('/api/store-manager/treasury/counts', [
            'actual_amount' => '226.25',
            'expected_balance' => '225.25',
        ])->assertCreated();
        $countId = $mismatch->json('data.count.id');
        $this->assertSame('1.00', $mismatch->json('data.count.variance_amount'));
        $this->assertTrue($mismatch->json('data.notification_created'));
        $this->assertSame($movementCount, TreasuryMovement::query()->count());
        $this->assertSame(1, SystemNotification::query()->where('audience', 'admin')->count());
        $this->assertStringContainsString('فرقاً قدره $1 في', SystemNotification::query()->firstOrFail()->description);
        $this->assertStringContainsString('countId='.$countId, SystemNotification::query()->firstOrFail()->link);

        $matched = $this->signInPortal($manager)->postJson('/api/store-manager/treasury/counts', [
            'actual_amount' => '225.25',
            'expected_balance' => '225.25',
        ])->assertCreated();
        $this->assertSame('0.00', $matched->json('data.count.variance_amount'));
        $this->assertFalse($matched->json('data.notification_created'));
        $this->assertSame(1, SystemNotification::query()->where('audience', 'admin')->count());

        $this->signInPortal($manager)->postJson('/api/store-manager/treasury/counts', [
            'actual_amount' => '225.25',
            'expected_balance' => '225.24',
        ])->assertStatus(409);
        $this->assertSame(2, TreasuryCashCount::query()->count());

        $admin = $this->createAdmin('treasury-count-admin@example.com');
        $this->signInPortal($admin)->getJson('/api/admin/treasury/counts/'.$countId)->assertOk()
            ->assertJsonPath('data.count.store.id', $branch->id)
            ->assertJsonPath('data.count.store.kind', 'physical')
            ->assertJsonPath('data.count.counted_by', 'Store Manager');
        $this->signInPortal($admin)->getJson('/api/admin/treasury/counts?store_id='.$branch->id)->assertOk()
            ->assertJsonCount(2, 'data.counts');
    }

    public function test_settlement_receipts_remain_separate_from_sales_and_expenses_are_reported_by_paid_date(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-11-20 12:00:00', 'UTC'));
        $admin = $this->createAdmin('settlement-report-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('settlement-report-branch@example.com', 'Settlement Report Branch');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $customer = $this->createCustomer('settlement-report-customer@example.com')[1];
        $order = $this->createOnlineOrder($customer->id, 'ORD-RECEIVABLE', '150.00', '2026-11-17 08:00:00', 'completed');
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
            'confirmed_at' => '2026-11-17 08:00:00',
        ]);
        $settlement = BranchSettlement::query()->create([
            'online_store_id' => $onlineStore->id,
            'branch_store_id' => $branch->id,
            'sent_amount' => '100.00',
            'sent_by_user_id' => $admin->id,
            'idempotency_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('b', 64),
            'sent_at' => '2026-11-18 09:00:00',
        ]);
        $receipt = BranchSettlementEvent::query()->create([
            'branch_settlement_id' => $settlement->id,
            'event_type' => 'receipt',
            'amount' => '40.00',
            'recorded_by_user_id' => $branchManager->id,
            'actual_recipient_user_id' => $branchManager->id,
            'received_at_store_id' => $branch->id,
            'idempotency_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('c', 64),
        ]);
        BranchSettlementEvent::query()->whereKey($receipt->id)->update([
            'created_at' => '2026-11-19 10:00:00',
            'updated_at' => '2026-11-19 10:00:00',
        ]);
        $futureReceipt = BranchSettlementEvent::query()->create([
            'branch_settlement_id' => $settlement->id,
            'event_type' => 'receipt',
            'amount' => '10.00',
            'recorded_by_user_id' => $branchManager->id,
            'actual_recipient_user_id' => $branchManager->id,
            'received_at_store_id' => $branch->id,
            'idempotency_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('0', 64),
        ]);
        BranchSettlementEvent::query()->whereKey($futureReceipt->id)->update([
            'created_at' => '2026-11-21 10:00:00',
            'updated_at' => '2026-11-21 10:00:00',
        ]);
        StoreExpense::query()->create([
            'store_id' => $branch->id,
            'recorded_by_user_id' => $branchManager->id,
            'request_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('d', 64),
            'description' => 'Daily supplies',
            'category' => 'supplies',
            'amount' => '7.65',
            'paid_at' => '2026-11-18 10:00:00',
        ]);
        $vendor = Vendor::query()->create(['name' => 'Report Vendor', 'normalized_name' => 'report vendor']);
        $invoice = VendorInvoice::query()->create([
            'store_id' => $branch->id,
            'vendor_id' => $vendor->id,
            'recorded_by_user_id' => $branchManager->id,
            'request_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('e', 64),
            'total_amount' => '30.00',
            'status' => 'open',
            'received_at' => '2026-11-18 08:00:00',
        ]);
        VendorInvoicePayment::query()->create([
            'vendor_invoice_id' => $invoice->id,
            'recorded_by_user_id' => $branchManager->id,
            'request_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('f', 64),
            'amount' => '12.34',
            'note' => null,
            'paid_at' => '2026-11-18 10:30:00',
        ]);

        $onlineManager = $this->createOnlineManager($onlineStore);
        StoreExpense::query()->create([
            'store_id' => $onlineStore->id,
            'recorded_by_user_id' => $onlineManager->id,
            'request_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('a', 64),
            'description' => 'Delivery fee',
            'category' => 'transport',
            'amount' => '3.50',
            'paid_at' => '2026-11-18 10:00:00',
        ]);
        $onlineInvoice = $invoice->replicate()->fill([
            'store_id' => $onlineStore->id, 'recorded_by_user_id' => $onlineManager->id, 'request_key' => (string) Str::uuid(),
        ]);
        $onlineInvoice->save();
        VendorInvoicePayment::query()->create([
            'vendor_invoice_id' => $onlineInvoice->id,
            'recorded_by_user_id' => $onlineManager->id,
            'request_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('b', 64),
            'amount' => '5.10',
            'paid_at' => '2026-11-18 10:30:00',
        ]);

        $period = '?from=2026-11-18&to=2026-11-18';
        $this->signInPortal($onlineManager)->getJson('/api/online-manager/reports/financial'.$period)->assertOk()
            ->assertJsonPath('data.expenses.expense_total', '3.50')
            ->assertJsonPath('data.expenses.vendor_payment_total', '5.10');
        $this->signInPortal($admin)->getJson('/api/admin/reports/financial'.$period)->assertOk()
            ->assertJsonPath('data.expenses.expense_total', '11.15')
            ->assertJsonPath('data.expenses.items', fn (array $items): bool => collect($items)->countBy('store.kind')->all() == ['physical' => 2, 'online' => 2])
            ->assertJsonPath('data.settlements.0.online_store.kind', 'online')
            ->assertJsonPath('data.receivables.0.store.kind', 'physical')
            ->assertJsonPath('data.expenses.vendor_payment_total', '17.44');
        $this->getJson('/api/admin/reports/financial'.$period.'&store_id='.$onlineStore->id)->assertOk()
            ->assertJsonPath('data.expenses.expense_total', '3.50')
            ->assertJsonPath('data.expenses.vendor_payment_total', '5.10');
        $this->getJson('/api/admin/reports/financial?from=2026-11-19&to=2026-11-19')->assertOk()
            ->assertJsonPath('data.expenses.expense_total', '0.00')
            ->assertJsonPath('data.expenses.vendor_payment_total', '0.00');

        $report = $this->signInPortal($branchManager)->getJson('/api/store-manager/reports/financial'.$period)->assertOk();
        $this->assertSame('2026-11-20T12:00:00+00:00', $report->json('data.settlement_balances_as_of'));
        $this->assertSame('110.00', $report->json('data.receivables.0.receivable_amount'));
        $this->assertSame('60.00', $report->json('data.receivables.0.under_review_amount'));
        $this->assertSame('under_review', $report->json('data.settlements.0.status'));
        $this->assertSame('40.00', $report->json('data.settlements.0.received_amount'));
        $this->assertNull($report->json('data.sales_by_channel.online.sales_amount'));
        $this->assertSame('7.65', $report->json('data.expenses.expense_total'));
        $this->assertSame('12.34', $report->json('data.expenses.vendor_payment_total'));
        $this->assertCount(2, $report->json('data.expenses.items'));
    }

    private function createOnlineManager(Store $onlineStore): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'phone' => '0999000099',
            'email' => 'financial-reports-online@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $manager = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        $onlineStore->forceFill(['store_manager_id' => $manager->id])->save();

        return $user;
    }

    private function createOnlineOrder(int $customerId, string $orderNumber, string $amount, string $placedAt, string $status): Cart
    {
        return Cart::query()->create([
            'customer_id' => $customerId,
            'status' => $status,
            'order_number' => $orderNumber,
            'payment_method' => 'cash_on_delivery',
            'placed_at' => $placedAt,
            'total_price_before_coupon' => $amount,
            'total_price_after_coupon' => $amount,
        ]);
    }

    private function recordMovement(Store $store, User $actor, string $type, string $sourceType, int $sourceId, string $amount, string $postedAt): void
    {
        TreasuryMovement::query()->create([
            'store_id' => $store->id,
            'movement_type' => $type,
            'source_type' => $sourceType,
            'source_id' => $sourceId,
            'signed_amount' => $amount,
            'recorded_by_user_id' => $actor->id,
            'posted_at' => $postedAt,
        ]);
    }
}
