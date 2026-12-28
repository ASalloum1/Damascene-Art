<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\InStoreSale;
use App\Models\InStoreSaleReturn;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Services\backoffice\PointOfSaleService;
use App\Services\returns\CustomerReturnService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\CreatesShippedOnlineOrders;
use Tests\TestCase;

class DailyLogReturnsSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use CreatesShippedOnlineOrders;
    use RefreshDatabase;

    public function test_refused_parcel_is_an_inspection_at_receipt_and_only_the_courier_expense_has_an_amount(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 20:59:59 UTC'));
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $online = $this->createRefusingOnlineManager();
        $order = $this->refusedOnlineOrder($online, $this->onlineStockProduct($branch, 'Parcel tray'), destination: $branch);
        $refusal = $order->refusal;
        $line = $order->productCarts()->sole();
        Storage::fake('public');
        $photo = $this->addProductPhoto($line->product, 'copper-tray.jpg');
        $this->signInPortal($manager)->getJson('/api/store-manager/daily-log')->assertOk()->assertJsonPath('data.entries', []);
        $this->travel(1)->second();
        $this->postJson("/api/store-manager/refused-parcels/$refusal->id/receive", [
            'courier_paid' => '12.50',
            'units' => [
                ['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'condition' => 'intact'],
                ['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'condition' => 'missing', 'note' => 'Missing piece'],
            ],
        ])->assertOk();

        $this->getJson('/api/store-manager/daily-log?date=2026-12-15')->assertOk()->assertJsonPath('data.entries', []);
        $entries = $this->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonCount(2, 'data.entries')->assertJsonPath('data.entries.0.type', 'expense')
            ->assertJsonPath('data.entries.0.category', 'transport')->assertJsonPath('data.entries.0.amount', '12.50')
            ->assertJsonPath('data.entries.0.description', $order->order_number)
            ->assertJsonPath('data.entries.0.occurred_at', '2026-12-15T21:00:00+00:00')
            ->assertJsonPath('data.entries.0.order_number', $order->order_number)
            ->assertJsonPath('data.entries.1.courier_paid', '12.50')
            ->assertJsonPath('data.entries.1.id', 'refused_parcel:'.$refusal->id)
            ->assertJsonPath('data.entries.1.type', 'refused_parcel')->assertJsonPath('data.entries.1.store_id', $branch->id)
            ->assertJsonPath('data.entries.1.reference', $order->order_number)->assertJsonMissingPath('data.entries.1.amount')
            ->assertJsonPath('data.entries.1.order_id', $order->id)
            // Nobody paid for the parcel: it stands outside both totals, and the courier's money is an expense.
            ->assertJsonPath('data.totals', [
                'sales' => ['in' => '0.00', 'out' => '0.00', 'kinds' => []],
                'expenses' => ['out' => '12.50', 'kinds' => [['type' => 'transport', 'amount' => '12.50']]],
            ])
            ->assertJsonPath('data.entries.1.occurred_at', '2026-12-15T21:00:00+00:00')
            ->assertJsonPath('data.entries.1.actor', 'Store Manager')
            ->assertJsonPath('data.entries.1.lines', [
                ['name' => 'Parcel tray', 'quantity' => 1, 'condition' => 'intact', 'image_urls' => [$photo]],
                ['name' => 'Parcel tray', 'quantity' => 1, 'condition' => 'missing', 'image_urls' => [$photo]],
            ])->assertJsonCount(1, 'data.movements')->assertJsonPath('data.movements.0.type', 'refusal_restock')
            ->assertJsonPath('data.movements.0.quantity_delta', 1)->json('data.entries');
        $this->signInPortal($online)->getJson('/api/online-manager/daily-log?store_id='.$branch->id)
            ->assertOk()->assertJsonPath('data.entries', []);
        $this->signInPortal($this->createAdmin())->getJson('/api/admin/daily-log')->assertOk()->assertJsonPath('data.entries', $entries);
        $this->getJson('/api/admin/daily-log?date=2026-12-17')->assertOk()->assertJsonPath('data.entries', []);
    }

    private function deliveredLine(Store $source): ProductCart
    {
        [, $customer] = $this->createCustomer();
        $product = $this->createProduct($source);
        $order = Cart::create([
            'customer_id' => $customer->id, 'status' => 'completed', 'order_number' => 'DA-350',
            'payment_method' => 'cash_on_delivery', 'placed_at' => '2026-12-14 21:15:00',
            'total_price_before_coupon' => 100, 'total_price_after_coupon' => 100,
        ]);

        return $order->productCarts()->create([
            'product_id' => $product->id, 'count' => 5, 'sum_price' => 100,
            'product_snapshot' => ['name' => 'Purchased mirror', 'price' => 20, 'product_id' => $product->id],
        ]);
    }

    public function test_receipts_count_accepted_pieces_at_each_site_and_only_sellable_units_restock(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 20:59:59 UTC'));
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        [$otherManager, , $other] = $this->createStoreManagerWithStore('other@example.com', 'Other');
        $onlineManager = $this->createRefusingOnlineManager();
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $line = $this->deliveredLine($other);
        Storage::fake('public');
        $photo = $this->addProductPhoto($line->product, 'mosaic-mirror.jpg');
        foreach ([[$manager, $branch], [$onlineManager, $online]] as [$actor, $site]) {
            TreasuryMovement::create([
                'store_id' => $site->id, 'movement_type' => 'opening_cash', 'source_type' => 'opening_cash',
                'source_id' => $site->id, 'signed_amount' => '50.00', 'posted_at' => now(), 'recorded_by_user_id' => $actor->id,
            ]);
        }
        $piece = ['product_cart_id' => $line->id, 'reason' => 'customer_preference'];
        $this->signInPortal($line->cart->customer->user)->postJson('/api/customers/orders/'.$line->cart_id.'/return-requests', [
            'items' => [$piece + ['unit_ordinal' => 1]],
        ])->assertCreated();
        $path = '/api/store-manager/return-visits';
        $visit = $this->signInPortal($manager)->postJson($path, ['order_number' => 'DA-350', 'items' => [
            $piece + ['unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'refund_amount' => '10.00'],
            $piece + ['unit_ordinal' => 2, 'decision' => 'accepted_damaged', 'refund_amount' => '2.50'],
            $piece + ['unit_ordinal' => 3, 'decision' => 'rejected'],
            $piece + ['unit_ordinal' => 4, 'decision' => 'promised'],
        ]])->assertCreated()->json('data.visit.id');
        $this->getJson('/api/store-manager/daily-log')->assertOk()->assertJsonPath('data.entries', []);
        $this->travel(1)->second();
        $this->postJson("$path/$visit/confirm")->assertOk()->assertJsonPath('data.visit.actual_paid', 12.5);
        $this->getJson('/api/store-manager/daily-log?date=2026-12-15')->assertOk()->assertJsonPath('data.entries', []);

        // The online dashboard reads visits but has no receipt endpoint.
        $service = app(CustomerReturnService::class);
        $draft = $service->createDraft($online, $onlineManager, ['order_number' => 'DA-350', 'items' => [
            $piece + ['unit_ordinal' => 5, 'decision' => 'accepted_damaged', 'refund_amount' => '4.25'],
        ]]);
        $service->confirmVisit($online, $onlineManager, $draft['id'], []);
        $balances = StoreStockBalance::pluck('quantity', 'id');
        $cash = TreasuryMovement::pluck('signed_amount', 'id');
        $log = $this->getJson('/api/store-manager/daily-log?store_id='.$online->id)->assertOk()
            ->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.id', 'online_return:'.$visit)
            ->assertJsonPath('data.entries.0.type', 'online_return')->assertJsonPath('data.entries.0.reference', 'RET-'.$visit)
            ->assertJsonPath('data.entries.0.store_id', $branch->id)->assertJsonPath('data.entries.0.actor', 'Store Manager')
            ->assertJsonPath('data.entries.0.occurred_at', '2026-12-15T21:00:00+00:00')
            ->assertJsonPath('data.entries.0.order_number', 'DA-350')->assertJsonPath('data.entries.0.amount', '12.50')
            ->assertJsonPath('data.entries.0.order_id', $line->cart_id)
            ->assertJsonPath('data.entries.0.lines', [['name' => 'Purchased mirror', 'quantity' => 2, 'image_urls' => [$photo]]])
            ->assertJsonCount(1, 'data.movements')->assertJsonPath('data.movements.0.type', 'return_restock')
            ->assertJsonPath('data.movements.0.quantity_delta', 1)->assertJsonPath('data.movements.0.product_id', $line->product_id)
            ->json('data.entries.0');
        $this->signInPortal($otherManager)->getJson('/api/store-manager/daily-log?store_id='.$branch->id)
            ->assertOk()->assertJsonPath('data.entries', [])->assertJsonPath('data.movements', []);
        $remote = $this->signInPortal($onlineManager)->getJson('/api/online-manager/daily-log?store_id='.$branch->id)
            ->assertOk()->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.store_id', $online->id)
            ->assertJsonPath('data.entries.0.reference', 'RET-'.$draft['id'])->assertJsonPath('data.entries.0.amount', '4.25')
            ->assertJsonPath('data.movements', [])->json('data.entries.0');
        $refunds = collect($this->getJson('/api/online-manager/reports/financial')->assertOk()
            ->assertJsonCount(2, 'data.returns')->json('data.returns'));
        $this->signInPortal($this->createAdmin());
        foreach ([$remote, $log] as $entry) {
            $refund = $refunds->sole('store.id', $entry['store_id']);
            $this->assertSame('2026-12-16', $refund['business_date']);
            $this->assertSame($entry['amount'], $refund['amount']);
            $this->getJson('/api/admin/daily-log?store_id='.$entry['store_id'])->assertOk()->assertJsonPath('data.entries', [$entry]);
        }
        $all = $this->getJson('/api/admin/daily-log')->assertOk()->assertJsonPath('data.totals.sales', [
            'in' => '0.00', 'out' => '16.75', 'kinds' => [['type' => 'online_return', 'amount' => '16.75']],
        ])->json('data.entries');
        $this->assertEqualsCanonicalizing([$log, $remote], $all);
        $this->assertEquals($balances, StoreStockBalance::pluck('quantity', 'id'));
        $this->assertEquals($cash, TreasuryMovement::pluck('signed_amount', 'id'));
        $this->assertSame('completed', $line->cart->fresh()->status);
    }

    public function test_zero_paid_damaged_receipt_keeps_the_legacy_order_number_without_posting_cash_or_rewriting_the_order(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-16 20:59:59 UTC'));
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $line = $this->deliveredLine($store);
        $path = '/api/store-manager/return-visits';
        $this->signInPortal($manager);
        $piece = ['product_cart_id' => $line->id, 'reason' => 'other'];
        $unreceived = $this->postJson($path, ['order_number' => 'DA-350', 'items' => [
            $piece + ['unit_ordinal' => 1, 'decision' => 'promised'],
            $piece + ['unit_ordinal' => 2, 'decision' => 'rejected'],
        ]])->assertCreated()->json('data.visit.id');
        $this->postJson("$path/$unreceived/confirm")->assertOk();
        $visit = $this->postJson($path, ['order_number' => 'DA-350', 'items' => [
            $piece + ['unit_ordinal' => 3, 'decision' => 'accepted_damaged', 'refund_amount' => '0.00'],
        ]])->assertCreated()->json('data.visit.id');
        $this->postJson("$path/$visit/confirm")->assertOk()->assertJsonPath('data.visit.actual_paid', 0);
        $line->cart->update(['order_number' => null]);
        $this->travel(1)->second();
        $this->getJson('/api/store-manager/daily-log')->assertOk()->assertJsonPath('data.entries', []);
        $this->getJson('/api/store-manager/daily-log?date=2026-12-16')->assertOk()
            ->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.id', 'online_return:'.$visit)
            ->assertJsonPath('data.entries.0.amount', '0.00')->assertJsonPath('data.movements', [])
            ->assertJsonPath('data.entries.0.order_number', sprintf('ORD-20261215-%04d', $line->cart_id));
        $this->assertNull($line->cart->fresh()->order_number);
        $this->assertDatabaseCount('treasury_movements', 0);
    }

    public function test_confirmed_zero_paid_pos_return_shows_accepted_units_without_a_payout(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 20:59:59 UTC'));
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $sale = app(PointOfSaleService::class)->confirmSale($store, $manager, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $this->createProduct($store)->id, 'quantity' => 3]],
        ]);
        $this->signInPortal($manager);
        $line = $this->getJson('/api/store-manager/pos/return-sales?invoice='.$sale['sale_number'])->assertOk()->json('data.items.0.id');
        $this->travel(1)->second();
        $id = $this->postJson('/api/store-manager/pos/returns', [
            'sale_id' => $sale['id'], 'items' => [
                ['sale_item_id' => $line, 'unit_ordinal' => 1, 'outcome' => 'sellable', 'amount' => '0.00'],
                ['sale_item_id' => $line, 'unit_ordinal' => 2, 'outcome' => 'damaged', 'amount' => '0.00'],
                ['sale_item_id' => $line, 'unit_ordinal' => 3, 'outcome' => 'rejected', 'rejected_condition' => 'damaged'],
            ],
        ])->assertCreated()->json('data.id');
        $this->getJson('/api/store-manager/daily-log')->assertOk()->assertJsonPath('data.entries', []);
        $this->postJson("/api/store-manager/pos/returns/$id/confirm", ['revision' => 1])->assertOk();
        $this->getJson('/api/store-manager/daily-log')->assertOk()->assertJsonPath('data.entries', [[
            'id' => 'pos_return_receipt:'.$id, 'type' => 'pos_return', 'store_id' => $store->id,
            'occurred_at' => '2026-12-15T21:00:00+00:00', 'reference' => 'POS-RET-'.$id,
            'amount' => '0.00', 'actor' => 'Store Manager', 'invoice_number' => $sale['sale_number'],
            'lines' => [['name' => 'Mosaic Mirror', 'quantity' => 2, 'image_urls' => []]],
        ]]);
        $this->getJson('/api/store-manager/reports/financial')->assertOk()->assertJsonPath('data.returns', []);
        $this->assertDatabaseMissing('treasury_movements', ['movement_type' => 'pos_return_refund']);
    }

    public function test_pos_refund_links_only_the_paying_branch_invoice_and_accepted_pieces_on_the_posting_day(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 20:59:59 UTC'));
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        Storage::fake('public');
        $photo = $this->addProductPhoto($product, 'mosaic-mirror.jpg');
        $sale = app(PointOfSaleService::class)->confirmSale($store, $manager, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $product->id, 'quantity' => 3]],
        ]);
        $this->signInPortal($manager);
        $line = $this->getJson('/api/store-manager/pos/return-sales?invoice='.$sale['sale_number'])->assertOk()->json('data.items.0.id');
        $id = $this->postJson('/api/store-manager/pos/returns', [
            'sale_id' => $sale['id'], 'items' => [
                ['sale_item_id' => $line, 'unit_ordinal' => 1, 'outcome' => 'sellable', 'amount' => '10.00'],
                ['sale_item_id' => $line, 'unit_ordinal' => 2, 'outcome' => 'damaged', 'amount' => '2.50'],
                ['sale_item_id' => $line, 'unit_ordinal' => 3, 'outcome' => 'rejected', 'rejected_condition' => 'damaged'],
            ],
        ])->assertCreated()->json('data.id');
        $this->travel(1)->second();
        $this->postJson("/api/store-manager/pos/returns/$id/confirm", ['revision' => 1])
            ->assertOk()->assertJsonPath('data.actual_paid', '12.50');
        $refund = TreasuryMovement::where('movement_type', 'pos_return_refund')->sole();
        $balances = StoreStockBalance::pluck('quantity', 'id');
        $cash = TreasuryMovement::pluck('signed_amount', 'id');
        $this->getJson('/api/store-manager/daily-log?date=2026-12-15')->assertOk()
            ->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.type', 'pos_sale');
        $log = $this->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.id', 'pos_return:'.$refund->id)
            ->assertJsonPath('data.entries.0.store_id', $store->id)->assertJsonPath('data.entries.0.reference', 'POS-RET-'.$id)
            ->assertJsonPath('data.entries.0.invoice_number', $sale['sale_number'])
            ->assertJsonPath('data.entries.0.lines', [['name' => 'Mosaic Mirror', 'quantity' => 2, 'image_urls' => [$photo]]])
            ->assertJsonPath('data.entries.0.actor', 'Store Manager')->assertJsonPath('data.entries.0.amount', '12.50')
            ->assertJsonPath('data.totals.sales', ['in' => '0.00', 'out' => '12.50', 'kinds' => [['type' => 'pos_return', 'amount' => '12.50']]])
            ->assertJsonPath('data.entries.0.occurred_at', '2026-12-15T21:00:00+00:00')->json('data');
        $this->assertEqualsCanonicalizing(['pos_return_restock', 'pos_return_refund'], array_column($log['movements'], 'type'));
        $this->getJson('/api/store-manager/reports/financial')->assertOk()->assertJsonCount(1, 'data.returns')
            ->assertJsonPath('data.returns.0.business_date', '2026-12-16')
            ->assertJsonPath('data.returns.0.amount', $log['entries'][0]['amount'])
            ->assertJsonPath('data.returns.0.reference', $sale['sale_number']);
        $this->assertEquals($balances, StoreStockBalance::pluck('quantity', 'id'));
        $this->assertEquals($cash, TreasuryMovement::pluck('signed_amount', 'id'));

        // A different source can share the same numeric key as a genuine refund.
        $unrelated = $refund->replicate()->fill(['source_type' => 'legacy', 'signed_amount' => '-1.23']);
        $unrelated->save();
        $this->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonPath('data.entries.1.id', 'pos_return:'.$unrelated->id)
            ->assertJsonPath('data.entries.1.invoice_number', null)->assertJsonPath('data.entries.1.lines', []);
        $unrelated->update(['posted_at' => now()->subDay()]);

        $receipt = InStoreSaleReturn::findOrFail($id);
        $receipt->update(['status' => 'draft']);
        $this->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonPath('data.entries.0.invoice_number', null)->assertJsonPath('data.entries.0.lines', []);
        $receipt->update(['status' => 'confirmed']);

        // A historical posting can outlive a reliable link to its receipt.
        [$otherManager, , $other] = $this->createStoreManagerWithStore('other@example.com', 'Other');
        $otherSale = app(PointOfSaleService::class)->confirmSale($other, $otherManager, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $this->createProduct($other, 'Private tray')->id, 'quantity' => 1]],
        ]);
        $receipt->items()->where('outcome', 'damaged')->update(['sale_item_id' => InStoreSale::findOrFail($otherSale['id'])->items()->sole()->id]);
        $this->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonPath('data.entries.0.lines', [['name' => 'Mosaic Mirror', 'quantity' => 1, 'image_urls' => [$photo]]])
            ->assertJsonMissing(['name' => 'Private tray']);
        $refund->update(['store_id' => $other->id, 'signed_amount' => '-7.25', 'posted_at' => now()->addDay()]);
        $this->getJson('/api/store-manager/daily-log')->assertOk()->assertJsonPath('data.entries', []);
        $this->signInPortal($otherManager)->getJson('/api/store-manager/daily-log?date=2026-12-17')->assertOk()
            ->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.amount', '7.25')
            ->assertJsonPath('data.entries.0.reference', 'POS-RET-'.$id)->assertJsonPath('data.entries.0.invoice_number', null)
            ->assertJsonPath('data.entries.0.lines', [])->assertJsonMissing(['name' => 'Mosaic Mirror']);
    }
}
