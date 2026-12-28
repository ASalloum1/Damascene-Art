<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\InStoreSale;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Services\backoffice\DailyStockLogService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DailyLogSalesSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_invoice_and_split_order_match_the_financial_report_once_at_the_selling_site(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 21:00:00 UTC'));
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        [$supplier, , $other] = $this->createStoreManagerWithStore('other@example.com', 'Coast');
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $mirror = $this->createProduct($branch);
        $box = $this->createProduct($branch, 'Box');
        Storage::fake('public')->put('secondary.jpg', file_get_contents(database_path('seeders/catalog-images/gift-basket.jpg')));
        $box->productImages()->create(['image_path' => 'secondary.jpg', 'sort_order' => 0]);
        $gallery = [$this->addProductPhoto($box, 'wooden-box.jpg'), Storage::disk('public')->url('secondary.jpg')];
        $sale = InStoreSale::create([
            'store_id' => $branch->id, 'confirmed_by_user_id' => $manager->id,
            'confirmation_key' => (string) Str::uuid(), 'request_fingerprint' => str_repeat('a', 64),
            'subtotal' => '60.00', 'coupon_code' => 'EID10', 'coupon_discount' => '10.00', 'total' => '50.00', 'confirmed_at' => now(),
        ]);
        foreach ([[$mirror, 2], [$box, 1]] as [$product, $quantity]) {
            $sale->items()->create([
                'product_id' => $product->id, 'product_name' => $product->name, 'quantity' => $quantity,
                'catalog_unit_price' => '20.00', 'unit_price' => '20.00', 'line_total' => 20 * $quantity,
            ]);
        }
        [, $customer] = $this->createCustomer();
        $order = Cart::create([
            'customer_id' => $customer->id, 'status' => 'completed', 'order_number' => 'DA-349',
            'placed_at' => now(), 'total_price_before_coupon' => '100.00', 'total_price_after_coupon' => '80.00',
        ]);
        $line = $order->productCarts()->create([
            'product_id' => $box->id, 'count' => 2, 'sum_price' => 100, 'product_snapshot' => ['name' => 'Original box'],
        ]);
        foreach ([$branch, $other] as $source) {
            $line->allocations()->create(['store_id' => $source->id, 'quantity' => 1, 'fulfillment_status' => 'received']);
        }
        foreach (['cart', 'cancelled', 'refused'] as $status) {
            $order->replicate()->fill(['status' => $status, 'order_number' => 'IGNORE-'.$status])->save();
        }

        TreasuryMovement::create([
            'store_id' => $branch->id, 'movement_type' => 'pos_sale', 'source_type' => 'in_store_sale',
            'source_id' => $sale->id, 'signed_amount' => '50.00', 'recorded_by_user_id' => $manager->id, 'posted_at' => now(),
        ]);
        $balances = StoreStockBalance::pluck('quantity', 'id');
        $movements = TreasuryMovement::pluck('signed_amount', 'id');
        $this->signInPortal($this->createAdmin());
        $all = $this->getJson('/api/admin/daily-log')->assertOk()
            ->assertJsonPath('data.timezone', 'Asia/Damascus')->assertJsonPath('data.date', '2026-12-16')
            ->assertJsonCount(2, 'data.entries')->assertJsonCount(4, 'data.movements')
            ->assertJsonPath('data.entries.0.id', 'online_sale:'.$order->id)
            ->assertJsonPath('data.entries.0.reference', 'DA-349')
            ->assertJsonPath('data.entries.0.amount', '80.00')
            ->assertJsonPath('data.entries.0.lines', [['name' => 'Original box', 'quantity' => 2, 'image_urls' => $gallery]])
            ->assertJsonPath('data.entries.0.order_id', $order->id)
            ->assertJsonPath('data.entries.1.id', 'pos_sale:'.$sale->id)
            ->assertJsonPath('data.entries.1.reference', $sale->invoiceNumber())
            ->assertJsonPath('data.entries.1.amount', '50.00')
            // What the till printed on the sale's receipt.
            ->assertJsonPath('data.entries.1.subtotal', '60.00')
            ->assertJsonPath('data.entries.1.coupon_code', 'EID10')
            ->assertJsonPath('data.entries.1.coupon_discount', '10.00')
            ->assertJsonPath('data.entries.1.lines', [
                ['name' => 'Mosaic Mirror', 'quantity' => 2, 'unit_price' => '20.00', 'line_total' => '40.00', 'image_urls' => []],
                ['name' => 'Box', 'quantity' => 1, 'unit_price' => '20.00', 'line_total' => '20.00', 'image_urls' => $gallery],
            ])
            ->assertJsonPath('data.totals', [
                'sales' => ['in' => '130.00', 'out' => '0.00', 'kinds' => [
                    ['type' => 'online_sale', 'amount' => '80.00'], ['type' => 'pos_sale', 'amount' => '50.00'],
                ]],
                'expenses' => ['out' => '0.00', 'kinds' => []],
            ])
            ->json('data');
        $this->assertEqualsCanonicalizing(['pos_sale', 'pos_sale', 'online_order', 'online_order'], array_column($all['movements'], 'type'));
        $this->assertSame($all['entries'], $this->getJson('/api/admin/daily-log')->json('data.entries'));
        foreach ([[$branch, 'in_store', 1], [$online, 'online', 0]] as [$site, $channel, $index]) {
            $entry = $all['entries'][$index];
            $this->assertSame($site->id, $entry['store_id']);
            $this->getJson('/api/admin/daily-log?store_id='.$site->id)->assertOk()->assertJsonPath('data.entries', [$entry])
                ->assertJsonPath('data.totals.sales.in', $entry['amount']);
            foreach (['', '?store_id='.$site->id] as $query) {
                $this->getJson('/api/admin/reports/financial'.$query)->assertOk()
                    ->assertJsonPath("data.sales_by_channel.$channel.sales_amount", $entry['amount']);
            }
        }
        $this->signInPortal($manager)->getJson('/api/store-manager/daily-log?section=requests&store_id='.$online->id)
            ->assertOk()->assertJsonPath('data.entries', [$all['entries'][1]])->assertJsonMissing(['name' => 'Original box']);
        $this->signInPortal($supplier)->getJson('/api/store-manager/daily-log?store_id='.$branch->id)
            ->assertOk()->assertJsonPath('data.entries', [])->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.type', 'online_order');
        $this->assertEquals($balances, StoreStockBalance::pluck('quantity', 'id'));
        $this->assertEquals($movements, TreasuryMovement::pluck('signed_amount', 'id'));
        $this->assertSame('completed', $order->fresh()->status);
    }

    public function test_sale_photos_are_loaded_in_bulk_and_a_missing_product_keeps_only_its_snapshot_name(): void
    {
        Storage::fake('public');
        [, $customer] = $this->createCustomer();
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $order = Cart::create(['customer_id' => $customer->id, 'status' => 'completed', 'placed_at' => now()]);
        $log = app(DailyStockLogService::class);
        $read = function () use ($log, $online) {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $lines = $log->forStore($online)['entries'][0]['lines'];
            DB::disableQueryLog();

            return [count(DB::getQueryLog()), $lines];
        };
        $photos = [];
        foreach (['mosaic-mirror.jpg', 'wooden-box.jpg', 'copper-tray.jpg'] as $index => $file) {
            $product = $this->createProduct($online, $file);
            $photos[] = [$this->addProductPhoto($product, $file)];
            $order->productCarts()->create(['product_id' => $product->id, 'count' => 1]);
            if ($index === 0) {
                [$single] = $read();
            }
        }
        [$multiple, $lines] = $read();
        $this->assertSame($single, $multiple);
        $this->assertEqualsCanonicalizing($photos, array_column($lines, 'image_urls'));

        $order->productCarts()->create([
            'product_id' => null, 'count' => 1, 'product_snapshot' => ['name' => 'Archived box', 'image' => $photos[0][0]],
        ]);
        [, $lines] = $read();
        $this->assertContains(['name' => 'Archived box', 'quantity' => 1, 'image_urls' => []], $lines);
    }

    public function test_simultaneous_sales_and_stock_movements_sort_by_numeric_id(): void
    {
        $this->freezeTime();
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $entries = $movements = [];
        for ($i = 0; $i < 10; $i++) {
            $sale = InStoreSale::create([
                'store_id' => $store->id, 'confirmed_by_user_id' => $manager->id,
                'confirmation_key' => (string) Str::uuid(), 'request_fingerprint' => str_repeat('a', 64),
                'subtotal' => 20, 'total' => 20, 'confirmed_at' => now(),
            ]);
            $item = $sale->items()->create([
                'product_id' => $product->id, 'product_name' => $product->name, 'quantity' => 1,
                'catalog_unit_price' => 20, 'unit_price' => 20, 'line_total' => 20,
            ]);
            $entries[] = 'pos_sale:'.$sale->id;
            $movements[] = 'pos-'.$item->id;
        }
        $log = $this->signInPortal($manager)->getJson('/api/store-manager/daily-log')->assertOk()->json('data');
        $this->assertSame([$entries, $movements], [array_column($log['entries'], 'id'), array_column($log['movements'], 'id')]);
    }

    public function test_a_legacy_sale_without_a_saved_total_contributes_zero(): void
    {
        [, $customer] = $this->createCustomer();
        Cart::create(['customer_id' => $customer->id, 'status' => 'completed', 'total_price_after_coupon' => null]);
        $this->signInPortal($this->createAdmin())->getJson('/api/admin/daily-log')->assertOk()
            ->assertJsonPath('data.entries.0.amount', '0.00');
        $this->getJson('/api/admin/reports/financial')->assertOk()->assertJsonPath('data.sales_by_channel.online.sales_amount', '0.00');
    }

    public function test_both_sales_views_exclude_legacy_cart_cancellation_and_refusal_aliases(): void
    {
        [, $customer] = $this->createCustomer();
        foreach (['in-progres', ' CANCELED ', 'refused-at-delivery', 'مرفوض عند الاستلام', null] as $status) {
            Cart::create(['customer_id' => $customer->id, 'status' => $status, 'total_price_after_coupon' => '15.00']);
        }
        $this->signInPortal($this->createAdmin())->getJson('/api/admin/daily-log')->assertOk()
            ->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.amount', '15.00');
        $this->getJson('/api/admin/reports/financial')->assertOk()->assertJsonPath('data.sales_by_channel.online.sales_amount', '15.00');
    }

    public function test_placement_or_legacy_creation_decides_the_half_open_day_and_newest_first_order(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 21:00:00 UTC'));
        [, $customer] = $this->createCustomer();
        foreach (['2026-12-15 20:59:59', null, '2026-12-16 20:59:59', '2026-12-16 21:00:00'] as $i => $placed) {
            Cart::create([
                'customer_id' => $customer->id, 'status' => 'completed', 'placed_at' => $placed,
                'order_number' => $placed ? 'TIME-'.$i : null, 'total_price_before_coupon' => '12.50',
                'total_price_after_coupon' => '10.05',
            ]);
        }
        $this->signInPortal($this->createAdmin());
        $this->getJson('/api/admin/daily-log?date=2026-12-15')->assertOk()
            ->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.reference', 'TIME-0');
        $this->getJson('/api/admin/daily-log')->assertOk()->assertJsonCount(2, 'data.entries')
            ->assertJsonPath('data.entries.0.reference', 'TIME-2')
            ->assertJsonPath('data.entries.1.reference', 'ORD-20261216-0002')
            ->assertJsonPath('data.entries.1.occurred_at', '2026-12-15T21:00:00+00:00')
            ->assertJsonPath('data.entries.1.amount', '10.05');
        $this->getJson('/api/admin/reports/financial')->assertOk()->assertJsonPath('data.sales_by_channel.online.sales_amount', '20.10');
        $this->getJson('/api/admin/daily-log?date=2026-12-17')->assertOk()
            ->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.reference', 'TIME-3');
    }
}
