<?php

namespace Tests\Feature\System;

use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Services\backoffice\PointOfSaleService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DailyLogReturnsSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_pos_refund_links_only_the_paying_branch_invoice_and_accepted_pieces_on_the_posting_day(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 20:59:59 UTC'));
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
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
            ->assertJsonPath('data.entries.0.lines', [['name' => 'Mosaic Mirror', 'quantity' => 2]])
            ->assertJsonPath('data.entries.0.actor', 'Store Manager')->assertJsonPath('data.entries.0.amount', '12.50')
            ->assertJsonPath('data.entries.0.occurred_at', '2026-12-15T21:00:00+00:00')->json('data');
        $this->assertEqualsCanonicalizing(['pos_return_restock', 'pos_return_refund'], array_column($log['movements'], 'type'));
        $this->getJson('/api/store-manager/reports/financial')->assertOk()->assertJsonCount(1, 'data.returns')
            ->assertJsonPath('data.returns.0.business_date', '2026-12-16')
            ->assertJsonPath('data.returns.0.amount', $log['entries'][0]['amount'])
            ->assertJsonPath('data.returns.0.reference', $sale['sale_number']);
        $this->assertEquals($balances, StoreStockBalance::pluck('quantity', 'id'));
        $this->assertEquals($cash, TreasuryMovement::pluck('signed_amount', 'id'));

        // A historical posting can outlive a reliable link to its receipt.
        [$otherManager, , $other] = $this->createStoreManagerWithStore('other@example.com', 'Other');
        $refund->update(['store_id' => $other->id, 'signed_amount' => '-7.25', 'posted_at' => now()->addDay()]);
        $this->getJson('/api/store-manager/daily-log')->assertOk()->assertJsonPath('data.entries', []);
        $this->signInPortal($otherManager)->getJson('/api/store-manager/daily-log?date=2026-12-17')->assertOk()
            ->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.amount', '7.25')
            ->assertJsonPath('data.entries.0.reference', 'POS-RET-'.$id)->assertJsonPath('data.entries.0.invoice_number', null)
            ->assertJsonPath('data.entries.0.lines', [])->assertJsonMissing(['name' => 'Mosaic Mirror']);
    }
}
