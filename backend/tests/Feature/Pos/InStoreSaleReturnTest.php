<?php

namespace Tests\Feature\Pos;

use App\Models\Coupon;
use App\Models\InStoreSale;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\backoffice\PointOfSaleService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class InStoreSaleReturnTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SALES = '/api/store-manager/pos/return-sales';

    private const RETURNS = '/api/store-manager/pos/returns';

    private function sale(array $pricing = [], ?int $unitPrice = null, string $email = 'manager@example.com'): array
    {
        [$manager, , $store] = $this->createStoreManagerWithStore($email);
        $product = $this->createProduct($store);
        $sale = app(PointOfSaleService::class)->confirmSale($store, $manager, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $product->id, 'quantity' => 3, 'unit_price' => $unitPrice]],
        ] + $pricing);
        $this->signInPortal($manager);

        return $sale;
    }

    public function test_both_invoice_forms_show_the_saved_coupon_shares(): void
    {
        Coupon::create(['name' => 'Offer', 'code' => 'SAVE20', 'type' => 'percentage', 'value' => 20, 'is_active' => true]);
        $sale = $this->sale(['coupon_code' => 'SAVE20']);
        foreach ([$sale['sale_number'], ' pos-'.$sale['id'].' '] as $invoice) {
            $this->getJson(self::SALES.'?invoice='.urlencode($invoice))->assertOk()
                ->assertJsonPath('data.sale_number', $sale['sale_number'])
                ->assertJsonPath('data.total', '288.00')
                ->assertJsonPath('data.items.0.quantity', 3)
                ->assertJsonPath('data.items.0.units.*.share', ['96.00', '96.00', '96.00']);
        }
    }

    public function test_inconsistent_coupon_net_blocks_lookup_draft_and_confirmation(): void
    {
        Coupon::create(['name' => 'Offer', 'code' => 'SAVE20', 'type' => 'percentage', 'value' => 20, 'is_active' => true]);
        $sale = $this->sale(['coupon_code' => 'SAVE20']);
        $selection = $this->selection($sale, 1);
        $id = $this->postJson(self::RETURNS, $selection)->assertCreated()->assertJsonPath('data.items.0.share', '96.00')->json('data.id');
        InStoreSale::findOrFail($sale['id'])->update(['total' => '360.00']);

        $this->confirm($id)->assertUnprocessable()->assertJsonPath('code', 'pos_amounts');
        $this->getJson(self::SALES.'?invoice='.$sale['sale_number'])->assertUnprocessable()->assertJsonPath('code', 'pos_amounts');
        $this->postJson(self::RETURNS, $selection)->assertUnprocessable()->assertJsonPath('code', 'pos_amounts');
        $this->getJson(self::RETURNS)->assertJsonPath('data.0.status', 'draft');
    }

    public function test_inconsistent_saved_sale_amounts_block_lookup_and_confirmation(): void
    {
        $sale = $this->sale();
        $selection = $this->selection($sale, 1);
        $draft = $this->postJson(self::RETURNS, $selection)->assertCreated()->json('data.id');
        $saved = InStoreSale::findOrFail($sale['id']);
        $saved->update(['subtotal' => '359.99']);
        $this->getJson(self::SALES.'?invoice='.$sale['sale_number'])->assertUnprocessable()->assertJsonPath('code', 'pos_amounts');
        $saved->items()->update(['line_total' => '359.99']);
        $this->postJson(self::RETURNS, $selection)->assertUnprocessable()->assertJsonPath('code', 'pos_amounts');
        $this->confirm($draft)->assertUnprocessable()->assertJsonPath('code', 'pos_amounts');
        $this->assertDatabaseCount('in_store_sale_acceptances', 0);
        $this->assertDatabaseCount('treasury_movements', 1);
    }

    public function test_recent_sales_supply_the_site_timezone_for_the_invoice_clock(): void
    {
        config(['app.site_timezone' => 'Asia/Dubai']);
        $this->travelTo(CarbonImmutable::parse('2026-12-10 20:30:00 UTC'));
        $sale = $this->sale();
        $this->getJson(self::SALES)->assertOk()
            ->assertJsonPath('data.0.sale_number', $sale['sale_number'])
            ->assertJsonPath('data.0.timezone', 'Asia/Dubai')
            ->assertJsonPath('data.0.confirmed_at', '2026-12-10T20:30:00+00:00');
    }

    public function test_recent_sales_name_their_products_and_count_the_pieces_that_came_back(): void
    {
        $sale = $this->sale();
        $line = InStoreSale::findOrFail($sale['id'])->items()->firstOrFail();
        $item = ['product_id' => $line->product_id, 'product_name' => $line->product_name, 'quantity' => 3];
        $this->getJson(self::SALES)->assertOk()->assertJsonPath('data.0.items', [$item + ['returned' => 0]]);

        $draft = $this->postJson(self::RETURNS, $this->selection($sale, 1, 2))->assertCreated()->json('data.id');
        $this->getJson(self::SALES)->assertJsonPath('data.0.items.0.returned', 0);
        $this->confirm($draft)->assertOk();
        $this->getJson(self::SALES)->assertJsonPath('data.0.items', [$item + ['returned' => 2]]);
    }

    public function test_recent_sales_take_the_same_number_of_queries_for_one_sale_and_for_many(): void
    {
        $first = $this->sale();
        $queries = fn (): int => $this->countQueries(fn () => $this->getJson(self::SALES)->assertOk());
        $queries(); // the first request also loads the session's user
        $one = $queries();
        $manager = User::whereEmail('manager@example.com')->firstOrFail();
        $store = InStoreSale::findOrFail($first['id'])->store;
        foreach (range(1, 4) as $_) {
            app(PointOfSaleService::class)->confirmSale($store, $manager, [
                'confirmation_key' => (string) Str::uuid(),
                'items' => [['product_id' => $this->createProduct($store)->id, 'quantity' => 1, 'unit_price' => null]],
            ]);
        }
        $this->assertSame($one, $queries());
        $this->getJson(self::SALES)->assertJsonCount(5, 'data');
    }

    private function countQueries(callable $run): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $run();
        DB::disableQueryLog();

        return count(DB::getQueryLog());
    }

    public function test_recent_list_and_lookup_respect_selling_branch_and_damascus_midnight(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-10 00:00:00', 'Asia/Damascus')->utc());
        $sale = $this->sale();
        [$other] = $this->createStoreManagerWithStore('other@example.com', 'Other');
        $this->signInPortal($other);
        $url = self::SALES.'?invoice='.$sale['sale_number'];
        $this->getJson(self::SALES)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($url)->assertForbidden()->assertJsonPath('code', 'pos_wrong_store');

        $this->travelTo(CarbonImmutable::parse('2026-12-13 23:59:59', 'Asia/Damascus')->utc());
        $this->signInPortal(User::whereEmail('manager@example.com')->firstOrFail());
        $this->getJson(self::SALES)->assertJsonPath('data.0.sale_number', $sale['sale_number']);
        $this->getJson($url)->assertOk();
        $this->travel(1)->second();
        $this->getJson(self::SALES)->assertJsonCount(0, 'data');
        $this->getJson($url)->assertConflict()->assertJsonPath('code', 'pos_expired');
    }

    #[DataProvider('manualPrices')]
    public function test_manual_total_above_subtotal_preserves_every_cent(int $price): void
    {
        $sale = $this->sale(['final_total' => '10.01'], $price);
        $this->getJson(self::SALES.'?invoice='.$sale['sale_number'])->assertOk()
            ->assertJsonPath('data.items.0.units.*.share', ['3.34', '3.34', '3.33']);
    }

    public static function manualPrices(): array
    {
        return [[0], [1]];
    }

    private function selection(array $sale, int ...$ordinals): array
    {
        $line = $this->getJson(self::SALES.'?invoice='.$sale['sale_number'])->assertOk()->json('data.items.0.id');

        return ['sale_id' => $sale['id'], 'items' => array_map(fn ($ordinal) => [
            'sale_item_id' => $line, 'unit_ordinal' => $ordinal, 'outcome' => 'sellable',
        ], $ordinals)];
    }

    public function test_a_draft_can_include_every_unit_on_a_101_piece_invoice_only_once(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, amount: 101);
        $sale = app(PointOfSaleService::class)->confirmSale($store, $manager, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $product->id, 'quantity' => 101]],
        ]);
        $this->signInPortal($manager);
        $this->postJson(self::RETURNS, $this->selection($sale, 1, 1))->assertUnprocessable();
        $this->postJson(self::RETURNS, $this->selection($sale, 102))->assertUnprocessable();
        $this->postJson(self::RETURNS, $this->selection($sale, ...range(1, 101)))->assertCreated()
            ->assertJsonPath('data.items.*.unit_ordinal', range(1, 101));
    }

    public function test_draft_can_be_resumed_edited_and_discarded_without_moving_stock_or_cash(): void
    {
        $sale = $this->sale(['final_total' => '10.01']);
        $selection = $this->selection($sale, 1);
        $draft = $this->postJson(self::RETURNS, $selection)->assertCreated()->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.items.0.amount', '3.34')->json('data');
        $url = self::RETURNS.'/'.$draft['id'];
        $this->getJson(self::RETURNS)->assertJsonPath('data.0.sale_number', $sale['sale_number'])
            ->assertJsonStructure(['data' => [['created_at']]]);
        $this->patchJson($url, $this->selection($sale, 3) + ['revision' => 1])->assertOk()->assertJsonPath('data.items.0.amount', '3.33');
        $this->patchJson($url, $selection + ['revision' => 1])->assertConflict();
        $this->deleteJson($url, ['revision' => 2])->assertOk();
        $this->getJson(self::RETURNS)->assertJsonCount(0, 'data');
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 3]);
        $this->assertDatabaseCount('treasury_movements', 1);
    }

    private function confirm(int $id, int $revision = 1): TestResponse
    {
        return $this->postJson(self::RETURNS.'/'.$id.'/confirm', ['revision' => $revision]);
    }

    public function test_stale_confirmation_must_reload_a_draft_but_replays_a_confirmed_receipt(): void
    {
        $sale = $this->sale(['final_total' => '10.01']);
        $id = $this->postJson(self::RETURNS, $this->selection($sale, 1))->assertCreated()->json('data.id');
        $this->patchJson(self::RETURNS.'/'.$id, $this->selection($sale, 3) + ['revision' => 1])->assertOk();
        $this->confirm($id)->assertConflict()->assertJsonPath('code', 'pos_stale');
        $this->getJson(self::RETURNS)->assertJsonPath('data.0.revision', 2);
        $recorded = $this->confirm($id, 2)->assertOk()->assertJsonPath('data.items.0.unit_ordinal', 3)
            ->assertJsonPath('data.actual_paid', '3.33')->assertJsonPath('data.replayed', false)->json('data');
        $this->confirm($id)->assertOk()->assertExactJson(['data' => ['replayed' => true] + $recorded]);
        $this->confirm($id, 2)->assertOk()->assertExactJson(['data' => ['replayed' => true] + $recorded]);
    }

    public function test_partial_refunds_keep_the_same_shares_and_accept_each_unit_once(): void
    {
        $sale = $this->sale(['final_total' => '10.01']);
        $selection = $this->selection($sale, 2);
        $first = $this->postJson(self::RETURNS, $selection)->assertCreated()->json('data.id');
        $competing = $this->postJson(self::RETURNS, $this->selection($sale, 1, 2))->assertCreated()->json('data.id');
        $this->confirm($first)->assertOk()->assertJsonPath('data.actual_paid', '3.34');
        $this->confirm($first)->assertOk()->assertJsonPath('data.status', 'confirmed');
        $this->confirm($competing)->assertConflict();
        $this->postJson(self::RETURNS, $selection)->assertConflict();
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 4]);
        $this->assertDatabaseCount('treasury_movements', 2);
        $this->assertDatabaseHas('treasury_movements', ['store_id' => $sale['store']['id'], 'source_type' => 'in_store_sale_return',
            'source_id' => $first, 'movement_type' => 'pos_return_refund', 'signed_amount' => -3.34]);

        $this->travel(1)->day();
        $this->signInPortal(User::whereEmail('manager@example.com')->firstOrFail());
        $this->getJson(self::SALES.'?invoice='.$sale['sale_number'])->assertJsonPath('data.items.0.units.*.returned', [false, true, false])
            ->assertJsonPath('data.items.0.units.*.share', ['3.34', '3.34', '3.33']);
        $last = $this->postJson(self::RETURNS, $this->selection($sale, 1, 3))->assertCreated()->json('data.id');
        $this->confirm($last)->assertOk()->assertJsonPath('data.actual_paid', '6.67');
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 6]);
        $this->assertDatabaseCount('treasury_movements', 3);
    }

    public function test_negative_balance_blocks_cash_but_allows_a_zero_share_without_a_movement(): void
    {
        $sale = $this->sale(['final_total' => '0.01']);
        $paid = $this->postJson(self::RETURNS, $this->selection($sale, 1))->json('data.id');
        $free = $this->postJson(self::RETURNS, $this->selection($sale, 2))->json('data.id');
        TreasuryMovement::create([
            'store_id' => $sale['store']['id'], 'movement_type' => 'expense', 'source_type' => 'expense',
            'source_id' => 1, 'signed_amount' => '-0.02', 'posted_at' => now(), 'recorded_by_user_id' => auth()->id(),
        ]);
        $this->confirm($paid)->assertConflict()->assertJsonPath('code', 'pos_cash');
        $this->confirm($free)->assertOk()->assertJsonPath('data.actual_paid', '0.00');
        $this->assertDatabaseCount('treasury_movements', 2);
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 4]);
    }

    public function test_damaged_piece_keeps_the_gross_sale_price_and_branch_custody_once_until_repair(): void
    {
        $sale = $this->sale(['final_total' => '10.01'], 80);
        $selection = $this->selection($sale, 1);
        $selection['items'][0]['outcome'] = 'damaged';
        $id = $this->postJson(self::RETURNS, $selection)->assertCreated()->json('data.id');
        $damage = '/api/store-manager/damaged-inventory';
        $this->getJson($damage)->assertOk()->assertJsonCount(0, 'data.items');
        $this->confirm($id)->assertOk()->assertJsonPath('data.actual_paid', '3.34');
        $this->confirm($id)->assertOk()->assertJsonPath('data.actual_paid', '3.34');
        $unit = $this->getJson($damage)->assertOk()->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.unit_amount', 80)
            ->assertJsonPath('data.items.0.classification_reason', 'in_store_sale_return')
            ->assertJsonPath('data.items.0.classified_by.id', User::whereEmail('manager@example.com')->value('id'))
            ->assertJsonPath('data.items.0.classified_store.id', $sale['store']['id'])
            ->assertJsonPath('data.items.0.current_store.id', $sale['store']['id'])
            ->assertJsonPath('data.items.0.status', 'damaged')->json('data.items.0.id');
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 3]);
        $this->assertDatabaseCount('treasury_movements', 2);
        $this->postJson($damage.'/'.$unit.'/repair-receipt')->assertOk();
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 4]);
    }

    public function test_deleted_product_blocks_damaged_receipt_even_after_draft_save(): void
    {
        $sale = $this->sale();
        $selection = $this->selection($sale, 1);
        $selection['items'][0]['outcome'] = 'damaged';
        $id = $this->postJson(self::RETURNS, $selection)->assertCreated()->json('data.id');
        InStoreSale::findOrFail($sale['id'])->items()->update(['product_id' => null]);
        $this->confirm($id)->assertConflict()->assertJsonPath('code', 'pos_product_deleted');
        $this->postJson(self::RETURNS, $selection)->assertConflict()->assertJsonPath('code', 'pos_product_deleted');
        $this->assertDatabaseCount('in_store_sale_acceptances', 0);
        $this->assertDatabaseCount('damaged_inventory_units', 0);
        $this->assertDatabaseCount('treasury_movements', 1);
    }

    public function test_rejected_piece_has_no_effect_and_can_be_accepted_later(): void
    {
        $sale = $this->sale();
        $selection = $this->selection($sale, 2);
        $selection['items'][0]['outcome'] = 'rejected';
        $selection['items'][0]['rejected_condition'] = 'damaged';
        $id = $this->postJson(self::RETURNS, $selection)->assertCreated()->assertJsonPath('data.items.0.amount', '0.00')->json('data.id');
        $this->getJson(self::RETURNS)->assertOk()->assertJsonPath('data.0.items.0.rejected_condition', 'damaged');
        $this->confirm($id)->assertOk()->assertJsonPath('data.actual_paid', '0.00');
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 3]);
        $this->assertDatabaseCount('damaged_inventory_units', 0);
        $this->assertDatabaseCount('treasury_movements', 1);
        $this->travel(1)->day();
        $this->signInPortal(User::whereEmail('manager@example.com')->firstOrFail());
        $next = $this->postJson(self::RETURNS, $this->selection($sale, 2))->assertCreated()->json('data.id');
        $this->confirm($next)->assertOk()->assertJsonPath('data.actual_paid', '120.00');
    }

    public function test_mixed_return_reduces_each_piece_independently_and_pays_only_the_accepted_amounts_once(): void
    {
        $sale = $this->sale(['final_total' => '10.01']);
        $selection = $this->selection($sale, 1, 2, 3);
        $selection['items'][0]['amount'] = '1.2';
        $selection['items'][1]['outcome'] = 'rejected';
        $selection['items'][2]['outcome'] = 'damaged';
        $selection['items'][2]['amount'] = '3.34';
        $this->postJson(self::RETURNS, $selection)->assertUnprocessable()->assertJsonPath('code', 'pos_share');
        $selection['items'][2]['amount'] = '2.05';
        $draft = $this->postJson(self::RETURNS, $selection)->assertCreated()
            ->assertJsonPath('data.items.*.amount', ['1.20', '0.00', '2.05'])->json('data.id');
        $this->confirm($draft)->assertOk()->assertJsonPath('data.actual_paid', '3.25');
        $this->confirm($draft)->assertOk()->assertJsonPath('data.actual_paid', '3.25');
        $this->getJson(self::SALES.'?invoice='.$sale['sale_number'])->assertOk()
            ->assertJsonPath('data.items.0.units.*.returned', [true, false, true])
            ->assertJsonPath('data.items.0.units.*.share', ['3.34', '3.34', '3.33']);
        $this->assertDatabaseCount('treasury_movements', 2);
        $this->assertDatabaseHas('treasury_movements', ['movement_type' => 'pos_return_refund', 'signed_amount' => -3.25]);
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 4]);
        $this->assertDatabaseCount('damaged_inventory_units', 1);
        $this->assertDatabaseHas('damaged_inventory_units', ['unit_amount' => 120]);
        $rows = collect($this->getJson('/api/store-manager/daily-log')->assertOk()->json('data.movements'));
        $this->assertSame(1, $rows->sole('type', 'pos_return_restock')['quantity_delta']);
    }

    public function test_draft_list_excludes_confirmed_returns_and_other_branches_drafts(): void
    {
        $other = $this->sale(email: 'other@example.com');
        $this->postJson(self::RETURNS, $this->selection($other, 1))->assertCreated();
        $sale = $this->sale();
        $confirmed = $this->postJson(self::RETURNS, $this->selection($sale, 1))->assertCreated()->json('data.id');
        $this->confirm($confirmed)->assertOk();
        $draft = $this->postJson(self::RETURNS, $this->selection($sale, 2))->assertCreated()->json('data.id');
        $this->getJson(self::RETURNS)->assertOk()->assertJsonPath('data.*.id', [$draft]);
    }

    public function test_branch_reports_and_daily_log_exclude_other_branch_and_prior_day_refunds(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-10 20:59:59 UTC'));
        $sale = $this->sale();
        $this->confirm($this->postJson(self::RETURNS, $this->selection($sale, 1))->assertCreated()->json('data.id'))->assertOk();
        $this->travel(1)->second();
        $other = $this->sale(email: 'other@example.com');
        $this->confirm($this->postJson(self::RETURNS, $this->selection($other, 2))->assertCreated()->json('data.id'))->assertOk();
        $this->signInPortal(User::whereEmail('manager@example.com')->firstOrFail());
        $this->getJson('/api/store-manager/reports/financial')->assertOk()
            ->assertJsonPath('data.sales_by_channel.in_store.refunds_amount', '0.00')->assertJsonCount(0, 'data.returns');
        $this->getJson('/api/store-manager/daily-log')->assertOk()->assertJsonCount(0, 'data.movements');
    }

    public function test_zero_reduction_after_a_cash_shortfall_confirms_receipt_without_payment(): void
    {
        $sale = $this->sale(['final_total' => '10.01']);
        $selection = $this->selection($sale, 1, 2);
        $selection['items'][1]['outcome'] = 'damaged';
        $id = $this->postJson(self::RETURNS, $selection)->assertCreated()->json('data.id');
        TreasuryMovement::create([
            'store_id' => $sale['store']['id'], 'movement_type' => 'expense', 'source_type' => 'expense',
            'source_id' => 1, 'signed_amount' => '-11.00', 'posted_at' => now(), 'recorded_by_user_id' => auth()->id(),
        ]);
        $this->confirm($id)->assertConflict()->assertJsonPath('code', 'pos_cash');
        $this->assertDatabaseCount('damaged_inventory_units', 0);
        $selection['items'][0]['amount'] = 0;
        $selection['items'][1]['amount'] = '0.00';
        $this->patchJson(self::RETURNS.'/'.$id, $selection + ['revision' => 1])->assertOk();
        $this->confirm($id, 2)->assertOk()->assertJsonPath('data.status', 'confirmed')->assertJsonPath('data.actual_paid', '0.00');
        $this->assertDatabaseCount('treasury_movements', 2);
        $this->assertDatabaseHas('store_stock_balances', ['quantity' => 4]);
        $this->assertDatabaseCount('damaged_inventory_units', 1);
    }

    public function test_expiration_between_draft_and_confirmation_does_not_invalidate_a_retry(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-10 10:00', 'Asia/Damascus')->utc());
        $sale = $this->sale();
        $this->travelTo(CarbonImmutable::parse('2026-12-13 23:59:59', 'Asia/Damascus')->utc());
        $this->signInPortal(User::whereEmail('manager@example.com')->firstOrFail());
        $selection = $this->selection($sale, 2);
        $draft = $this->postJson(self::RETURNS, $selection)->assertCreated()->json('data.id');
        $paid = $this->postJson(self::RETURNS, $this->selection($sale, 1))->assertCreated()->json('data.id');
        $this->confirm($paid)->assertOk();
        $this->getJson(self::RETURNS)->assertOk()->assertJsonPath('data.0.return_expired_on', null);
        $this->travel(1)->second();
        $this->getJson(self::RETURNS)->assertOk()->assertJsonPath('data.0.return_expired_on', '2026-12-13');
        $this->confirm($draft)->assertConflict()->assertJsonPath('code', 'pos_expired');
        $this->postJson(self::RETURNS, $selection)->assertConflict();
        $this->confirm($paid)->assertOk()->assertJsonPath('data.actual_paid', '120.00');
        $this->assertDatabaseCount('treasury_movements', 2);
    }

    public function test_a_mismatched_refund_source_never_discloses_another_branch_invoice(): void
    {
        $sale = $this->sale();
        $id = $this->postJson(self::RETURNS, $this->selection($sale, 1))->assertCreated()->json('data.id');
        $this->confirm($id)->assertOk();
        [$manager, , $store] = $this->createStoreManagerWithStore('other@example.com', 'Other');
        TreasuryMovement::where('movement_type', 'pos_return_refund')->update(['store_id' => $store->id]);
        $this->signInPortal($manager)->getJson('/api/store-manager/reports/financial')->assertOk()
            ->assertJsonCount(1, 'data.returns')->assertJsonPath('data.returns.0.reference', null);
        $this->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonPath('data.movements.0.reference', 'POS-RET-'.$id.' · −$120.00');
    }

    public function test_refund_day_net_and_log_count_the_payout_once_and_each_restock_separately(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-10 20:59:59 UTC'));
        $sale = $this->sale(['final_total' => '10.01']);
        $id = $this->postJson(self::RETURNS, $this->selection($sale, 1, 3))->json('data.id');
        $this->travel(1)->second();
        $this->confirm($id)->assertOk();
        $this->getJson('/api/store-manager/reports/financial')->assertOk()
            ->assertJsonPath('data.sales_by_channel.in_store.net_amount', '-6.67')
            ->assertJsonPath('data.sales_by_channel.in_store.refunds_amount', '6.67')
            ->assertJsonPath('data.sales_by_channel.online.refunds_amount', '0.00')
            ->assertJsonPath('data.returns.0.channel', 'in_store')
            ->assertJsonPath('data.returns.0.reference', $sale['sale_number']);
        $rows = collect($this->getJson('/api/store-manager/daily-log')->assertOk()->json('data.movements'));
        $this->assertCount(3, $rows);
        $this->assertSame([1, 1], $rows->where('type', 'pos_return_restock')->pluck('quantity_delta')->all());
        $refund = $rows->sole('type', 'pos_return_refund');
        $this->assertNull($refund['quantity_delta']);
        $this->assertSame($sale['sale_number'].' · −$6.67', $refund['reference']);
        $this->getJson('/api/store-manager/dashboard')->assertJsonPath('data.workbench.site.movements.0.description_en', 'In-store sale refund');
        $this->signInPortal($this->createAdmin())->getJson('/api/admin/dashboard')->assertOk()
            ->assertJsonPath('data.workbench.totals.combined_sales', '-6.67');
    }
}
