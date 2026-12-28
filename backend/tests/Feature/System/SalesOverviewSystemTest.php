<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\InStoreSale;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\TreasuryMovement;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** The report's comparison: what it adds up to for each role, and which earlier days it stands beside (#404). */
class SalesOverviewSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const ADMIN = '/api/admin/reports/financial';

    private Store $online;

    private Store $downtown;

    private Store $coast;

    private User $seller;

    private User $coastSeller;

    private int $customerId;

    private ?User $admin = null;

    private int $sources = 0;

    protected function setUp(): void
    {
        parent::setUp();
        // Sunday 27 December 2026, 13:00 in Damascus.
        $this->travelTo(CarbonImmutable::parse('2026-12-27 10:00:00', 'UTC'));
        $this->online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        [$this->seller, , $this->downtown] = $this->createStoreManagerWithStore('downtown@example.com', 'Downtown');
        [$this->coastSeller, , $this->coast] = $this->createStoreManagerWithStore('coast@example.com', 'Coast');
        $this->customerId = $this->createCustomer('overview@example.com')[1]->id;
    }

    public function test_the_points_and_the_sites_add_up_to_the_net_of_each_role(): void
    {
        $this->sale($this->downtown, '100.10', '2026-12-02 09:00:00');
        $this->sale($this->downtown, '50.00', '2026-12-05 09:00:00');
        $this->sale($this->coast, '70.25', '2026-12-05 21:30:00'); // 00:30 on the 6th in Damascus
        $this->order('200.00', '2026-12-03 09:00:00');
        $this->order('999.00', '2026-12-03 09:00:00', 'refused');
        $this->refund($this->downtown, 'pos_return_refund', '20.05', '2026-12-06 09:00:00');
        $this->refund($this->coast, 'customer_return_refund', '30.00', '2026-12-07 09:00:00');
        $this->refund($this->downtown, 'customer_return_refund', '5.00', '2026-12-07 09:00:00');
        $this->sale($this->downtown, '80.00', '2026-11-05 09:00:00');
        $this->order('10.00', '2026-11-06 09:00:00');

        $admin = $this->createAdmin();
        $manager = $this->onlineManager();
        $month = '?from=2026-12-01&to=2026-12-27';
        $reports = [
            'admin' => [$admin, self::ADMIN.$month, 36530, 9000],
            'admin, one branch' => [$admin, self::ADMIN.$month.'&store_id='.$this->downtown->id, 13005, 8000],
            'admin, the online store' => [$admin, self::ADMIN.$month.'&store_id='.$this->online->id, 16500, 1000],
            'branch' => [$this->seller, '/api/store-manager/reports/financial'.$month, 13005, 8000],
            'online' => [$manager, '/api/online-manager/reports/financial'.$month, 16500, 1000],
        ];
        foreach ($reports as $who => [$actor, $path, $net, $before]) {
            $data = $this->signInPortal($actor)->getJson($path)->assertOk()->json('data');
            $header = $this->cents($data['sales_by_channel']['online']['net_amount']) + $this->cents($data['sales_by_channel']['in_store']['net_amount']);
            $overview = $data['overview'];
            $this->assertSame($net, $header, $who);
            $this->assertSame($net, $this->cents($overview['net_amount']), $who);
            $this->assertSame($net, $this->sum($overview['points'], 'net_amount'), $who);
            $this->assertSame($before, $this->cents($overview['before']['net_amount']), $who);
            $this->assertSame($before, $this->sum($overview['points'], 'before_net_amount'), $who);
            $this->assertSame($this->cents($overview['before']['sales_amount']), $this->sum($overview['points'], 'before_sales_amount'), $who);
            $this->assertCount(27, $overview['points'], $who);
            if ($who === 'admin') {
                $this->assertSame($net, $this->sum($overview['sites'], 'net_amount'));
                $this->assertSame($before, $this->sum($overview['sites'], 'before_net_amount'));
                foreach ($overview['sites'] as $site) {
                    $this->assertSame($this->cents($site['sales_amount']), $this->sum($site['points'], 'sales_amount'));
                }
                // The online store carries the refunds of its orders although the branches paid them.
                $this->assertSame([[$this->online->id, '165.00'], [$this->downtown->id, '130.05'], [$this->coast->id, '70.25']],
                    array_map(fn (array $site): array => [$site['store']['id'], $site['net_amount']], $overview['sites']));
                $this->assertSame([45, 36, 19], array_column($overview['sites'], 'share_percent'), 'a share of the net, as the page says');
                $this->assertSame(['amount' => '275.30', 'percent' => 306], $overview['change']);
                $this->assertSame('70.25', $overview['points'][5]['sales_amount'], 'half past midnight belongs to the 6th');
            } else {
                $this->assertArrayNotHasKey('sites', $overview, $who);
            }
        }
    }

    public function test_a_period_stands_beside_the_days_that_match_it(): void
    {
        $this->sale($this->downtown, '1.00', '2026-01-02 09:00:00');
        $this->sale($this->downtown, '10.00', '2026-12-20 09:59:00');
        $this->sale($this->downtown, '20.00', '2026-12-20 10:01:00');
        $this->sale($this->downtown, '40.00', '2026-11-27 09:59:00');
        $this->sale($this->downtown, '80.00', '2026-11-27 10:01:00');

        // Today against the same weekday last week, and only up to this hour.
        $today = $this->overview('2026-12-27', '2026-12-27');
        $this->assertSame(['weekday', '2026-12-20', '2026-12-20', '2026-12-20T10:00:00+00:00', '10.00'], $this->before($today));
        $this->assertSame('hour', $today['step']);
        $this->assertSame(['2026-12-20 12:00'], array_column($today['points'], 'before_key'));
        // A day that is over counts whole.
        $this->assertSame(['weekday', '2026-12-20', '2026-12-20', null, '30.00'], $this->before($this->overview('2026-12-27', '2026-12-27', '2026-12-28 10:00:00')));
        // The month so far against the same days of the month before; a month that is over against all of it.
        $this->travelTo(CarbonImmutable::parse('2026-12-27 10:00:00', 'UTC'));
        $this->assertSame(['month', '2026-11-01', '2026-11-27', '2026-11-27T10:00:00+00:00', '40.00'], $this->before($this->overview('2026-12-01', '2026-12-27')));
        $november = $this->overview('2026-11-01', '2026-11-30');
        $this->assertSame(['month', '2026-10-01', '2026-10-31', null, '0.00'], $this->before($november));
        $this->assertSame([null, '2026-10-31'], [end($november['points'])['key'], end($november['points'])['before_key']]);
        $this->assertSame(['amount' => '120.00', 'percent' => null], $november['change']);
        // The 31st of a month after one of 30 days: that whole month.
        $this->assertSame(['month', '2026-11-01', '2026-11-30', null, '120.00'], $this->before($this->overview('2026-12-01', '2026-12-31', '2026-12-31 10:00:00')));
        // Any other days against as many days before them.
        $this->travelTo(CarbonImmutable::parse('2026-12-27 10:00:00', 'UTC'));
        $this->assertSame(['days', '2026-12-14', '2026-12-20', '2026-12-20T10:00:00+00:00', '10.00'], $this->before($this->overview('2026-12-21', '2026-12-27')));
        $long = $this->overview('2026-09-01', '2026-12-26');
        $this->assertSame('week', $long['step']);
        $this->assertSame(['2026-09-01', '2026-09-08'], array_slice(array_column($long['points'], 'key'), 0, 2));
        $this->assertSame(15000, $this->sum($long['points'], 'net_amount'));
        // A mistyped year must not make the server count a point for each week since then.
        $centuries = $this->overview('0202-12-01', '2026-12-26');
        $this->assertSame([[], null, '151.00'], [$centuries['points'], $centuries['before'], $centuries['net_amount']]);
    }

    public function test_it_says_when_there_is_nothing_to_compare_with(): void
    {
        $this->sale($this->downtown, '10.00', '2026-12-22 09:00:00');
        $this->sale($this->coast, '10.00', '2026-11-10 09:00:00');

        $one = $this->signInPortal($this->admin = $this->createAdmin())->getJson(self::ADMIN.'?from=2026-12-01&to=2026-12-27&store_id='.$this->downtown->id)->assertOk()->json('data.overview');
        $this->assertNull($one['before']);
        $this->assertNull($one['change']);
        $this->assertSame([null], array_values(array_unique(array_column($one['points'], 'before_net_amount'))));
        // Sales that began on the 10th are not a whole month before.
        $this->assertSame('2026-11-10', $this->overview('2026-12-01', '2026-12-27')['before']['recorded_from']);
    }

    private function overview(string $from, string $to, ?string $now = null): array
    {
        if ($now) {
            $this->travelTo(CarbonImmutable::parse($now, 'UTC'));
        }

        // Moving the clock ends the session, so each look signs in again.
        return $this->signInPortal($this->admin ??= $this->createAdmin())->getJson(self::ADMIN."?from={$from}&to={$to}")->assertOk()->json('data.overview');
    }

    private function before(array $overview): array
    {
        return array_map(fn (string $key) => $overview['before'][$key], ['rule', 'from', 'to', 'until', 'net_amount']);
    }

    private function cents(?string $amount): int
    {
        return (int) round((float) $amount * 100);
    }

    private function sum(array $rows, string $key): int
    {
        return array_sum(array_map(fn (array $row): int => $this->cents($row[$key]), $rows));
    }

    private function sale(Store $store, string $total, string $at): void
    {
        InStoreSale::query()->create([
            'store_id' => $store->id, 'confirmed_by_user_id' => $this->seller->id, 'confirmation_key' => (string) Str::uuid(),
            'request_fingerprint' => str_repeat('a', 64), 'subtotal' => $total, 'total' => $total, 'confirmed_at' => $at,
        ]);
    }

    private function order(string $total, string $at, string $status = 'completed'): void
    {
        Cart::query()->create([
            'customer_id' => $this->customerId, 'status' => $status, 'order_number' => 'ORD-'.Str::random(8),
            'payment_method' => 'cash_on_delivery', 'placed_at' => $at, 'total_price_before_coupon' => $total, 'total_price_after_coupon' => $total,
        ]);
    }

    private function refund(Store $store, string $type, string $amount, string $at): void
    {
        TreasuryMovement::query()->create([
            'store_id' => $store->id, 'movement_type' => $type, 'source_type' => $type === 'pos_return_refund' ? 'in_store_sale_return' : 'customer_return',
            'source_id' => ++$this->sources, 'signed_amount' => '-'.$amount, 'recorded_by_user_id' => $this->seller->id, 'posted_at' => $at,
        ]);
    }

    private function onlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'phone' => '0999000099', 'email' => 'overview-online@example.com',
            'password' => 'password123', 'address' => 'Damascus', 'type' => 'online-manager', 'status' => 'active',
        ]);
        $this->online->forceFill(['store_manager_id' => StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active'])->id])->save();

        return $user;
    }
}
