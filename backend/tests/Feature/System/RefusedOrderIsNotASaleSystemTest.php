<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\CreatesShippedOnlineOrders;
use Tests\TestCase;

/**
 * #194, #301: an order refused at delivery is not counted as a sale, like a cancelled order.
 * Each figure below sees one shipped order and one refused order of $200 placed the same day.
 */
class RefusedOrderIsNotASaleSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use CreatesShippedOnlineOrders;
    use RefreshDatabase;

    private User $onlineManager;

    private User $admin;

    private Store $branch;

    private User $branchManager;

    protected function setUp(): void
    {
        parent::setUp();
        // Noon in Damascus, far from either end of the site day.
        $this->travelTo('2026-12-16 09:00:00');
        $this->onlineManager = $this->createRefusingOnlineManager();
        $this->admin = $this->createAdmin();
        [$this->branchManager, , $this->branch] = $this->createStoreManagerWithStore('refusal-branch@example.com', 'Bab Touma');
    }

    public function test_the_financial_reports_count_only_the_shipped_order_as_an_online_sale(): void
    {
        $product = $this->onlineStockProduct($this->branch, 'Report Vase');
        $this->shippedOnlineOrder($this->onlineManager, $product);
        $this->refusedOnlineOrder($this->onlineManager, $product);

        foreach ([[$this->onlineManager, 'online-manager'], [$this->admin, 'admin']] as [$actor, $role]) {
            $report = $this->signInPortal($actor)->getJson("/api/{$role}/reports/financial?from=2026-12-16&to=2026-12-16")->assertOk();
            $this->assertSame('200.00', $report->json('data.sales_by_channel.online.sales_amount'), $role);
        }
    }

    public function test_the_dashboards_neither_count_a_refused_order_as_sold_today_nor_offer_it_for_shipping(): void
    {
        $product = $this->onlineStockProduct($this->branch, 'Dashboard Vase');
        $this->shippedOnlineOrder($this->onlineManager, $product);
        $refused = $this->refusedOnlineOrder($this->onlineManager, $product);

        $online = $this->signInPortal($this->onlineManager)->getJson('/api/online-manager/dashboard')->assertOk();
        $this->assertSame(200, $this->metric($online->json('data.metrics'), 'today_online_sales'));
        $ready = collect($online->json('data.tasks'))->firstWhere('key', 'orders_ready_to_ship');
        $this->assertSame(0, $ready['count']);
        $this->assertNotContains('on-ship-'.$refused->id, collect($online->json('data.workbench.tasks'))->pluck('id')->all());

        $admin = $this->signInPortal($this->admin)->getJson('/api/admin/dashboard')->assertOk();
        $this->assertSame(200, $this->metric($admin->json('data.metrics'), 'today_online_sales'));
    }

    /** Cash on delivery was never paid for a refused parcel, so it is neither a payment nor a refund. */
    public function test_the_admin_transactions_record_no_payment_and_no_refund_for_a_refused_order(): void
    {
        $product = $this->onlineStockProduct($this->branch, 'Transaction Vase');
        $shipped = $this->shippedOnlineOrder($this->onlineManager, $product);
        $refused = $this->refusedOnlineOrder($this->onlineManager, $product);

        $financials = $this->signInPortal($this->admin)->getJson('/api/admin/financials')->assertOk();
        $transactions = collect($financials->json('data.transactions'))->keyBy('order_id');
        $this->assertSame(['دفعة', 'مكتملة'], [$transactions[$shipped->id]['type'], $transactions[$shipped->id]['status']]);
        $this->assertArrayNotHasKey($refused->id, $transactions->all());
        $this->assertEquals(
            ['total_revenue' => 200, 'refunds_total' => 0, 'average_order_value' => 200, 'completed_transactions' => 1],
            $financials->json('data.summary'),
        );
    }

    public function test_the_admin_analytics_count_only_the_shipped_order_in_revenue_and_product_sales(): void
    {
        $product = $this->onlineStockProduct($this->branch, 'Analytics Vase');
        $this->shippedOnlineOrder($this->onlineManager, $product);
        $this->refusedOnlineOrder($this->onlineManager, $product);

        $analytics = $this->signInPortal($this->admin)->getJson('/api/admin/analytics')->assertOk();
        $this->assertEquals(200, collect($analytics->json('data.monthly_revenue'))->firstWhere('month', '2026-12')['total']);
        $this->assertSame(2, collect($analytics->json('data.top_products'))->firstWhere('id', $product->id)['sold_count']);
    }

    public function test_restock_demand_counts_the_units_of_the_shipped_order_only(): void
    {
        $product = $this->onlineStockProduct($this->branch, 'Restock Vase');
        $this->shippedOnlineOrder($this->onlineManager, $product);
        $this->refusedOnlineOrder($this->onlineManager, $product);

        $lineId = $this->signInPortal($this->branchManager)->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [['product_id' => $product->id, 'quantity' => 4]],
        ])->assertCreated()->json('data.request.lines.0.id');
        $locations = $this->signInPortal($this->admin)
            ->getJson('/api/admin/product-requests/restock/'.$lineId.'/comparison?days=30')
            ->assertOk()
            ->json('data.comparison.locations');
        $online = collect($locations)->firstWhere('kind', 'online');
        $this->assertSame(2, $online['sales_quantity']);
    }

    /**
     * The daily log lists stock movements, not sales: the units left with the parcel, and they come
     * back only when the destination receives and inspects it (#302). Hiding the refused order's
     * out-row, as a cancelled order's is hidden once its stock is restored, would leave that receipt
     * with no matching departure.
     */
    public function test_the_daily_log_keeps_the_units_that_left_with_a_refused_parcel(): void
    {
        $product = $this->onlineStockProduct($this->branch, 'Log Vase');
        $refused = $this->refusedOnlineOrder($this->onlineManager, $product);

        $movements = collect($this->signInPortal($this->admin)->getJson('/api/admin/daily-log?date=2026-12-16')->assertOk()->json('data.movements'));
        $row = $movements->firstWhere('reference', $refused->order_number);
        $this->assertNotNull($row);
        $this->assertSame(['online_order', 'out', -2], [$row['type'], $row['direction'], $row['quantity_delta']]);
    }

    /** @param list<array<string, mixed>> $metrics */
    private function metric(array $metrics, string $key): int|float
    {
        return collect($metrics)->firstWhere('key', $key)['amount'];
    }
}
