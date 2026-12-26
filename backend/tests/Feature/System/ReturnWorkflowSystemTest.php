<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\returns\CustomerReturnService;
use App\Support\ApiPresenter;
use App\Support\OrderJourney;
use Database\Seeders\E2EBranchSettlementSeeder;
use Database\Seeders\E2EOnlineManagerSeeder;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ReturnWorkflowSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_branch_can_start_a_return_without_customer_request_and_draft_has_no_stock_or_cash_effects(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('returns-branch@example.com', 'Return Branch');
        [, $customer] = $this->createCustomer('returns-customer@example.com');
        $product = $this->createLegacyProduct($branch, 'Return Bowl', oldPrice: 100, newPrice: 100, amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 5,
            'reserved_quantity' => 2,
        ]);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-RET-001',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 200,
            'product_snapshot' => [
                'product_id' => $product->id,
                'name' => 'Return Bowl at purchase',
                'image' => 'return-bowl.jpg',
                'price' => 100,
            ],
        ]);
        Shipping::query()->create([
            'cart_id' => $order->id,
            'recipient_name' => 'Rama Ali',
            'recipient_phone' => '0999000003',
            'country' => 'Syria',
            'street' => 'Bab Touma',
            'city' => 'Damascus',
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'shipping_fee' => 30,
        ]);

        $order->update(['status' => 'shipped']);
        // #243: `order_status` names this refusal; `order_number` 422s mean unsafe saved amounts.
        $this->signInPortal($branchManager)->getJson('/api/store-manager/return-orders?order_number='.$order->order_number)
            ->assertStatus(422)->assertJsonValidationErrors('order_status')->assertJsonMissingValidationErrors('order_number');
        $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'reason' => 'customer_preference']],
        ])->assertStatus(422)->assertJsonValidationErrors('order_status');
        $order->update(['status' => 'completed']);
        $response = $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'accepted_sellable',
                'reason' => 'customer_preference',
                'note' => 'Customer changed their mind.',
            ]],
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.visit.status', 'draft')
            ->assertJsonPath('data.visit.order_number', $order->order_number)
            ->assertJsonPath('data.visit.store.id', $branch->id)
            ->assertJsonPath('data.visit.items.0.snapshot.name', 'Return Bowl at purchase')
            ->assertJsonPath('data.visit.items.0.refundable_amount', 100)
            ->assertJsonPath('data.visit.due_amount', 100);

        $this->signInPortal($branchManager)->getJson('/api/store-manager/return-visits')->assertOk()
            ->assertJsonPath('data.drafts.0.due_amount', 100)
            ->assertJsonPath('data.drafts.0.items.0.reason', 'customer_preference')
            ->assertJsonPath('data.drafts.0.items.0.note', 'Customer changed their mind.');

        $this->assertSame(5, (int) $balance->fresh()->quantity);
        $this->assertSame(2, (int) $balance->fresh()->reserved_quantity);
        $this->assertSame(0, DB::table('treasury_movements')->count());
        $this->assertSame(0, DB::table('damaged_inventory_units')->count());
        $this->assertStringNotContainsString('returns-customer@example.com', $response->getContent());

        $visitId = $response->json('data.visit.id');
        $reviewedFingerprint = $response->json('data.visit.preview_fingerprint');
        $updated = $this->signInPortal($branchManager)->patchJson('/api/store-manager/return-visits/'.$visitId, [
            'preview_fingerprint' => $reviewedFingerprint,
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'rejected', 'reason' => 'other', 'note' => 'Revised inspection']],
        ])->assertOk()->assertJsonPath('data.visit.due_amount', 0)->assertJsonPath('data.visit.items.0.note', 'Revised inspection');
        $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', [
            'preview_fingerprint' => $reviewedFingerprint,
        ])->assertStatus(409);
        $updated = $this->signInPortal($branchManager)->patchJson('/api/store-manager/return-visits/'.$visitId, [
            'preview_fingerprint' => $updated->json('data.visit.preview_fingerprint'),
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'reason' => 'customer_preference']],
        ])->assertOk()->assertJsonPath('data.visit.due_amount', 100);
        $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', [
            'actual_paid' => 500,
        ])->assertStatus(422);
        $this->signInPortal($branchManager)->getJson('/api/store-manager/return-visits')->assertOk()
            ->assertJsonPath('data.drafts.0.items.0.unit_ordinal', 1)
            ->assertJsonPath('data.drafts.0.items.0.decision', 'accepted_sellable');
        $this->assertSame(5, (int) $balance->fresh()->quantity);
        $this->assertSame(0, DB::table('treasury_movements')->count());

        $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', [
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'rejected', 'reason' => 'other']],
        ])->assertStatus(422);
        $this->signInPortal($branchManager)->patchJson('/api/store-manager/return-visits/'.$visitId, [
            'preview_fingerprint' => $updated->json('data.visit.preview_fingerprint'),
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'rejected', 'reason' => 'other', 'note' => 'Inspection rejected']],
        ])->assertOk();
        $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', [])
            ->assertOk()->assertJsonPath('data.visit.items.0.decision', 'rejected')->assertJsonPath('data.visit.actual_paid', 0);
        $this->assertSame(5, (int) $balance->fresh()->quantity);
        $this->assertSame(0, DB::table('treasury_movements')->count());
    }

    public function test_branch_lookup_displays_saved_purchase_facts_without_customer_identity(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('lookup-branch@example.com', 'Lookup Branch');
        [, $customer] = $this->createCustomer('lookup-customer@example.com');
        $product = $this->createLegacyProduct($branch, 'Snapshot Tray', oldPrice: 120, newPrice: 90, amount: 0);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-RET-LOOKUP',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => 180,
            'total_price_after_coupon' => 150,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 180,
            'product_snapshot' => [
                'product_id' => $product->id,
                'name' => 'Snapshot Tray at purchase',
                'image' => 'snapshot-tray.jpg',
                'price' => 90,
            ],
        ]);
        Shipping::query()->create([
            'cart_id' => $order->id,
            'recipient_name' => 'Private Customer Name',
            'recipient_phone' => '0999000088',
            'country' => 'Syria',
            'street' => 'Private Street',
            'city' => 'Damascus',
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'shipping_fee' => 25,
        ]);

        $response = $this->signInPortal($branchManager)->getJson('/api/store-manager/return-orders?order_number='.$order->order_number);

        $response->assertOk()
            ->assertJsonPath('data.order.order_number', $order->order_number)
            ->assertJsonPath('data.order.items.0.product_cart_id', $line->id)
            ->assertJsonPath('data.order.items.0.snapshot.name', 'Snapshot Tray at purchase')
            ->assertJsonPath('data.order.items.0.units.0.refundable_amount', 75)
            ->assertJsonPath('data.order.items.0.units.1.refundable_amount', 75)
            ->assertJsonPath('data.order.shipping_fee', 25)
            ->assertJsonPath('data.order.status_label', 'تم التسليم')
            ->assertJsonMissingPath('data.order.customer');
        $this->assertStringNotContainsString('lookup-customer@example.com', $response->getContent());
        $this->assertStringNotContainsString('Private Customer Name', $response->getContent());
        $this->assertSame(['75.00', '75.00'], $line->fresh()->product_snapshot['refundable_unit_prices']);
    }

    public function test_branch_lookup_accepts_the_generated_order_number_for_a_legacy_order(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 15)->setTime(21, 30));
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('legacy-return-branch@example.com', 'Legacy Return Branch');
        [, $customer] = $this->createCustomer('legacy-return-customer@example.com');
        $product = $this->createLegacyProduct($branch, 'Legacy Snapshot Bowl', oldPrice: 70, newPrice: 70, amount: 0);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => null,
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => 70,
            'total_price_after_coupon' => 70,
        ]);
        ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 1,
            'sum_price' => 70,
            'product_snapshot' => ['product_id' => $product->id, 'name' => 'Legacy Snapshot Bowl', 'price' => 70],
        ]);

        $orderNumber = sprintf('ORD-20261216-%04d', $order->id);
        $this->signInPortal($branchManager)->getJson('/api/store-manager/return-orders?order_number='.$orderNumber)
            ->assertOk()
            ->assertJsonPath('data.order.order_number', $orderNumber);

        $this->assertDatabaseHas('carts', ['id' => $order->id, 'order_number' => $orderNumber]);
    }

    public function test_online_piece_refunds_are_limited_to_the_accepted_units_own_share_on_create_and_update(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('cap@example.com', 'Cap');
        [$order, $line] = $this->createDeliveredReturnOrder($branch, 'cap-buyer@example.com', 'ORD-RET-CAP');
        $order->update(['total_price_after_coupon' => '150.01']);
        $url = '/api/store-manager/return-visits';
        $piece = ['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'decision' => 'accepted_sellable', 'reason' => 'other'];
        $this->signInPortal($manager);
        $create = fn (array $item) => $this->postJson($url, ['order_number' => $order->order_number, 'items' => [$item]]);
        $create($piece + ['refund_amount' => '75.01'])->assertUnprocessable()->assertJsonPath('code', 'pos_share');
        foreach (['-1', '0.001', '1e1'] as $amount) {
            $create($piece + ['refund_amount' => $amount])->assertUnprocessable();
        }
        foreach (['promised', 'rejected'] as $decision) {
            $create(['decision' => $decision, 'refund_amount' => 0] + $piece)->assertUnprocessable();
        }
        $draft = $create($piece + ['refund_amount' => '75.00'])->assertCreated()->json('data.visit');
        $this->patchJson($url.'/'.$draft['id'], [
            'preview_fingerprint' => $draft['preview_fingerprint'],
            'items' => [$piece + ['refund_amount' => '75.01']],
        ])->assertUnprocessable()->assertJsonPath('code', 'pos_share');
        $this->patchJson($url.'/'.$draft['id'], [
            'preview_fingerprint' => $draft['preview_fingerprint'],
            'items' => [['decision' => 'rejected'] + $piece],
        ])->assertOk()->assertJsonPath('data.visit.items.0.refund_amount', null);
    }

    public function test_online_piece_refunds_survive_reopening_and_editing_a_draft(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('pieces@example.com', 'Pieces');
        [$order, $line] = $this->createDeliveredReturnOrder($branch, 'pieces-buyer@example.com', 'ORD-RET-PIECES');
        $items = [
            ['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'reason' => 'other', 'refund_amount' => '12.35'],
            ['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'decision' => 'accepted_damaged', 'reason' => 'other'],
        ];
        $url = '/api/store-manager/return-visits';
        $draft = $this->signInPortal($manager)->postJson($url, ['order_number' => $order->order_number, 'items' => $items])
            ->assertCreated()->assertJsonPath('data.visit.items.0.refundable_amount', 100)
            ->assertJsonPath('data.visit.items.0.refund_amount', 12.35)
            ->assertJsonPath('data.visit.items.1.refund_amount', null)->json('data.visit');

        $items[0]['refund_amount'] = 0;
        $items[1]['refund_amount'] = '8.50';
        $this->patchJson($url.'/'.$draft['id'], ['preview_fingerprint' => $draft['preview_fingerprint'], 'items' => $items])->assertOk();
        $this->getJson($url)->assertOk()
            ->assertJsonPath('data.drafts.0.items.0.refund_amount', 0)
            ->assertJsonPath('data.drafts.0.items.1.refund_amount', 8.5);
        $this->postJson($url.'/'.$draft['id'].'/confirm', ['preview_fingerprint' => $draft['preview_fingerprint']])->assertStatus(409);
    }

    public function test_sqlite_confirmation_takes_the_branch_write_lock_before_transactional_reads(): void
    {
        if (DB::getDriverName() !== 'sqlite') {
            $this->markTestSkipped('SQLite deferred transactions only.');
        }

        [$manager, , $branch] = $this->createStoreManagerWithStore('lock@example.com', 'Receiving branch');
        [$order, $line] = $this->createDeliveredReturnOrder($branch, 'lock-buyer@example.com', 'ORD-RET-LOCK');
        $visit = $this->createReturnDraft($manager, $order, $line);
        $level = DB::transactionLevel();
        $first = null;
        DB::listen(function (QueryExecuted $query) use ($level, &$first) {
            if ($query->connection->transactionLevel() > $level) {
                $first ??= $query;
            }
        });

        app(CustomerReturnService::class)->confirmVisit($branch, $manager, $visit, []);

        $this->assertStringStartsWith('update "stores"', $first->sql);
        $this->assertSame([$branch->id], $first->bindings);
    }

    public function test_seeded_cod_return_reprices_shipping_before_paying_the_reviewed_piece_total(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $this->seed();
        $this->seed([E2EOnlineManagerSeeder::class, E2EBranchSettlementSeeder::class]);
        $order = Cart::where('status', 'completed')->whereHas('shipping')->sole();
        $number = ApiPresenter::orderNumber($order);
        $this->signInPortal(User::whereEmail('manager1@example.com')->firstOrFail());
        $lookup = $this->getJson('/api/store-manager/return-orders?order_number='.$number)
            ->assertOk()->assertJsonPath('data.order.payment_method', 'cash_on_delivery')->json('data.order');
        $this->assertGreaterThan(0, $lookup['shipping_fee']);
        $items = [];
        foreach (['18.75', '22.50', '85.50'] as $index => $refund) {
            $items[] = [
                'product_cart_id' => $lookup['items'][0]['product_cart_id'], 'unit_ordinal' => $index + 1,
                'decision' => 'accepted_sellable', 'reason' => 'customer_preference', 'refund_amount' => $refund,
            ];
        }
        $url = '/api/store-manager/return-visits';
        $draft = $this->postJson($url, ['order_number' => $number, 'items' => $items])
            ->assertCreated()->assertJsonPath('data.visit.shipping_due_amount', 0)->json('data.visit');
        $url .= '/'.$draft['id'];
        $revised = $this->patchJson($url, [
            'preview_fingerprint' => $draft['preview_fingerprint'],
            'items' => array_map(fn ($item) => ['reason' => 'store_error'] + $item, $items),
        ])->assertOk()->assertJsonPath('data.visit.shipping_due_amount', $lookup['shipping_fee'])->json('data.visit');
        $this->postJson($url.'/confirm', ['preview_fingerprint' => $draft['preview_fingerprint']])->assertConflict();
        $payout = 126.75 + $lookup['shipping_fee'];
        $this->postJson($url.'/confirm', ['preview_fingerprint' => $revised['preview_fingerprint'], 'actual_paid' => $payout])
            ->assertOk()->assertJsonPath('data.visit.actual_paid', $payout);
        $this->getJson('/api/store-manager/reports/financial')->assertOk()
            ->assertJsonFragment(['order_number' => $number, 'amount' => number_format($payout, 2, '.', '')]);
    }

    public function test_online_payout_adds_shipping_once_to_reduced_and_legacy_full_share_pieces(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('refund@example.com', 'Refund');
        [$order, $line] = $this->createDeliveredReturnOrder($branch, 'refund-buyer@example.com', 'ORD-RET-SUM');
        Shipping::query()->create([
            'cart_id' => $order->id, 'recipient_name' => 'Buyer', 'recipient_phone' => '0999000003',
            'country' => 'Syria', 'street' => 'Main Road', 'city' => 'Damascus',
            'shipping_type' => 'standard', 'wrapping_type' => 'standard', 'shipping_fee' => '30.25',
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $branch->id, 'recorded_by_user_id' => $manager->id, 'posted_at' => now(),
            'movement_type' => 'opening_balance', 'source_type' => 'test_fixture', 'source_id' => $branch->id,
            'signed_amount' => '142.60',
        ]);
        $url = '/api/store-manager/return-visits';
        $draft = $this->signInPortal($manager)->postJson($url, [
            'order_number' => $order->order_number,
            'items' => [
                ['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_damaged', 'reason' => 'arrival_damage', 'refund_amount' => '12.35'],
                ['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'decision' => 'accepted_sellable', 'reason' => 'store_error'],
            ],
        ])->assertCreated()->assertJsonPath('data.visit.shipping_due_amount', 30.25)
            ->assertJsonPath('data.visit.due_amount', 230.25)->json('data.visit');
        $this->assertDatabaseHas('customer_return_visit_items', ['id' => $draft['items'][1]['id'], 'refund_amount' => null]);
        $confirm = $url.'/'.$draft['id'].'/confirm';
        $this->postJson($confirm, ['actual_paid' => '1000000000000000000'])->assertUnprocessable();
        $this->postJson($confirm, ['actual_paid' => '112.35'])->assertUnprocessable();
        $this->postJson($confirm, ['actual_paid' => '230.25'])->assertUnprocessable();
        $this->postJson($confirm, ['preview_fingerprint' => $draft['preview_fingerprint']])
            ->assertOk()->assertJsonPath('data.visit.actual_paid', 142.6)
            ->assertJsonPath('data.visit.shipping_due_amount', 30.25)
            ->assertJsonPath('data.visit.merchandise_due_amount', 200);
        $this->assertDatabaseHas('damaged_inventory_units', ['customer_return_visit_item_id' => $draft['items'][0]['id'], 'unit_amount' => 100]);
        $this->assertDatabaseHas('treasury_movements', [
            'movement_type' => 'customer_return_refund', 'source_id' => $draft['id'], 'signed_amount' => '-142.60',
        ]);
        $refund = array_last(OrderJourney::of($order->refresh()));
        $this->assertSame(['refunded', 'Refund', 142.6, 30.25], [$refund['step'], $refund['place'], $refund['amount'], $refund['shipping']]);
    }

    public function test_confirmation_receives_sellable_units_pays_actual_cash_once_and_creates_the_branch_receivable(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('confirm-branch@example.com', 'Confirm Branch');
        [, $customer] = $this->createCustomer('confirm-customer@example.com');
        $product = $this->createLegacyProduct($branch, 'Returnable Tray', oldPrice: 100, newPrice: 100, amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 4,
            'reserved_quantity' => 1,
        ]);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-RET-CONFIRM',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 200,
            'product_snapshot' => [
                'product_id' => $product->id,
                'name' => 'Returnable Tray',
                'image' => 'tray.jpg',
                'price' => 100,
            ],
        ]);
        Shipping::query()->create([
            'cart_id' => $order->id,
            'recipient_name' => 'Customer Name',
            'recipient_phone' => '0999000003',
            'country' => 'Syria',
            'street' => 'Main Road',
            'city' => 'Damascus',
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'shipping_fee' => 30,
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'opening_balance',
            'source_type' => 'test_fixture',
            'source_id' => $branch->id,
            'signed_amount' => 150,
            'recorded_by_user_id' => $branchManager->id,
            'posted_at' => now(),
        ]);

        $draft = $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'accepted_sellable',
                'reason' => 'store_error',
            ]],
        ])->assertCreated();
        $visitId = $draft->json('data.visit.id');

        $this->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', ['actual_paid' => 100])
            ->assertOk()
            ->assertJsonPath('data.visit.status', 'confirmed')
            ->assertJsonPath('data.visit.merchandise_due_amount', 100)
            ->assertJsonPath('data.visit.shipping_due_amount', 0)
            ->assertJsonPath('data.visit.due_amount', 100)
            ->assertJsonPath('data.visit.actual_paid', 100);

        $this->assertSame(5, (int) $balance->fresh()->quantity);
        $this->assertSame(1, (int) $balance->fresh()->reserved_quantity);
        $this->assertDatabaseHas('customer_return_unit_acceptances', [
            'product_cart_id' => $line->id,
            'unit_ordinal' => 1,
            'customer_return_visit_item_id' => $draft->json('data.visit.items.0.id'),
            'store_id' => $branch->id,
        ]);
        $this->assertDatabaseHas('treasury_movements', [
            'store_id' => $branch->id,
            'movement_type' => 'customer_return_refund',
            'source_type' => 'customer_return',
            'source_id' => $visitId,
            'signed_amount' => '-100.00',
            'recorded_by_user_id' => $branchManager->id,
        ]);
        $this->assertSame(50.0, (float) DB::table('treasury_movements')->where('store_id', $branch->id)->sum('signed_amount'));
        $this->assertSame(100.0, (float) DB::table('customer_return_visits')->where('store_id', $branch->id)->where('status', 'confirmed')->sum('actual_paid'));

        $this->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', ['actual_paid' => 0])
            ->assertOk()
            ->assertJsonPath('data.visit.actual_paid', 100);
        $this->assertSame(5, (int) $balance->fresh()->quantity);
        $this->assertSame(2, TreasuryMovement::query()->where('store_id', $branch->id)->count());
        $this->assertSame(1, DB::table('customer_return_unit_acceptances')->where('product_cart_id', $line->id)->count());
    }

    public function test_payout_cannot_exceed_due_or_branch_treasury_and_explicit_zero_still_receives_once(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('zero-branch@example.com', 'Zero Branch');
        [, $customer] = $this->createCustomer('zero-customer@example.com');
        $product = $this->createLegacyProduct($branch, 'Zero Payout Bowl', oldPrice: 100, newPrice: 100, amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 0,
            'reserved_quantity' => 0,
        ]);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-RET-ZERO',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => 100,
            'total_price_after_coupon' => 100,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 1,
            'sum_price' => 100,
            'product_snapshot' => ['product_id' => $product->id, 'name' => 'Zero Payout Bowl', 'price' => 100],
        ]);
        TreasuryMovement::query()->create([
            'store_id' => $branch->id,
            'movement_type' => 'opening_balance',
            'source_type' => 'test_fixture',
            'source_id' => $branch->id,
            'signed_amount' => 25,
            'recorded_by_user_id' => $branchManager->id,
            'posted_at' => now(),
        ]);

        $draft = $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'accepted_sellable',
                'reason' => 'customer_preference',
                'refund_amount' => 26,
            ]],
        ])->assertCreated();
        $visitId = $draft->json('data.visit.id');

        $this->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', ['actual_paid' => 101])->assertStatus(422);
        $this->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', ['actual_paid' => 25])->assertStatus(422);
        $this->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', ['actual_paid' => 26])->assertStatus(409);
        $this->assertSame('draft', DB::table('customer_return_visits')->where('id', $visitId)->value('status'));
        $this->assertSame(0, (int) $balance->fresh()->quantity);
        $this->assertSame(1, TreasuryMovement::query()->where('store_id', $branch->id)->count());

        $this->patchJson('/api/store-manager/return-visits/'.$visitId, [
            'preview_fingerprint' => $draft->json('data.visit.preview_fingerprint'),
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'accepted_sellable',
                'reason' => 'customer_preference',
                'refund_amount' => 0,
            ]],
        ])->assertOk();
        $this->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', ['actual_paid' => 0])
            ->assertOk()
            ->assertJsonPath('data.visit.due_amount', 100)
            ->assertJsonPath('data.visit.actual_paid', 0);
        $this->assertSame(1, (int) $balance->fresh()->quantity);
        $this->assertSame(1, TreasuryMovement::query()->where('store_id', $branch->id)->count());
        $this->assertSame(0.0, (float) DB::table('customer_return_visits')->where('id', $visitId)->value('actual_paid'));
        $this->assertSame(0, DB::table('customer_return_visits')->where('store_id', $branch->id)->where('status', 'confirmed')->sum('actual_paid'));

        $this->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', ['actual_paid' => 20])
            ->assertOk()
            ->assertJsonPath('data.visit.actual_paid', 0);
        $this->assertSame(1, (int) $balance->fresh()->quantity);
        $this->assertSame(1, TreasuryMovement::query()->where('store_id', $branch->id)->count());
    }

    public static function shippingRefunds(): array
    {
        return [
            'legacy fee' => [30, null, 30, 130, 130],
            'legacy fee takes precedence on an order dispatched later' => [30, 12.50, 30, 130, 130],
            'agreed shipping price' => [null, 12.50, 12.50, 112.50, 112.50],
            'zero piece refund still pays and consumes shipping' => [null, 12.50, 12.50, 112.50, 12.50, 'store_error', 'cash_on_delivery', 0],
            'first visit was for customer preference' => [null, 12.50, 0, 100, 100, 'customer_preference'],
            'historical non-COD order' => [30, null, 0, 100, 100, 'store_error', 'card'],
            'historical Arabic cash-on-delivery value' => [30, null, 30, 130, 130, 'store_error', 'دفع عند التسليم'],
        ];
    }

    #[DataProvider('shippingRefunds')]
    public function test_two_branches_refund_shipping_once_only_when_both_visits_and_payment_qualify(
        ?int $legacyFee, ?float $price, int|float $shipping, int|float $due, int|float $paid,
        string $firstReason = 'store_error', string $paymentMethod = 'cash_on_delivery', ?int $pieceRefund = null,
    ): void {
        [$firstManager, , $firstBranch] = $this->createStoreManagerWithStore('two-visits-one@example.com', 'First Return Branch');
        [$secondManager, , $secondBranch] = $this->createStoreManagerWithStore('two-visits-two@example.com', 'Second Return Branch');
        [, $customer] = $this->createCustomer('two-visits-customer@example.com');
        $product = $this->createLegacyProduct($firstBranch, 'Two Visit Vase', oldPrice: 100, newPrice: 100, amount: 0);
        $firstBalance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $firstBranch->id,
            'quantity' => 0,
            'reserved_quantity' => 0,
        ]);
        $secondBalance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $secondBranch->id,
            'quantity' => 0,
            'reserved_quantity' => 0,
        ]);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-RET-TWO-VISITS',
            'payment_method' => $paymentMethod,
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 200,
            'product_snapshot' => ['product_id' => $product->id, 'name' => 'Two Visit Vase', 'price' => 100],
        ]);
        Shipping::query()->create([
            'cart_id' => $order->id,
            'recipient_name' => 'Customer Name',
            'recipient_phone' => '0999000003',
            'country' => 'Syria',
            'street' => 'Main Road',
            'city' => 'Damascus',
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'shipping_fee' => $legacyFee,
            'agreed_shipping_price' => $price,
        ]);
        foreach ([[$firstManager, $firstBranch], [$secondManager, $secondBranch]] as [$manager, $branch]) {
            TreasuryMovement::query()->create([
                'store_id' => $branch->id,
                'movement_type' => 'opening_balance',
                'source_type' => 'test_fixture',
                'source_id' => $branch->id,
                'signed_amount' => 150,
                'recorded_by_user_id' => $manager->id,
                'posted_at' => now(),
            ]);
        }

        $this->signInPortal($firstManager)->getJson('/api/store-manager/return-orders?order_number='.$order->order_number)
            ->assertOk()->assertJsonPath('data.order.shipping_fee', $legacyFee)
            ->assertJsonPath('data.order.agreed_shipping_price', $price);
        $firstDraft = $this->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'accepted_sellable',
                'reason' => $firstReason,
                'refund_amount' => 50,
            ]],
        ])->assertCreated();
        $firstDraft->assertJsonPath('data.visit.due_amount', 100)
            ->assertJsonPath('data.visit.shipping_refund_by_reason', []);
        $firstVisitId = $firstDraft->json('data.visit.id');
        $this->postJson('/api/store-manager/return-visits/'.$firstVisitId.'/confirm')
            ->assertOk()
            ->assertJsonPath('data.visit.merchandise_due_amount', 100)
            ->assertJsonPath('data.visit.shipping_due_amount', 0)
            ->assertJsonPath('data.visit.actual_paid', 50);

        $secondDraft = $this->signInPortal($secondManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 2,
                'decision' => 'accepted_sellable',
                'reason' => 'arrival_damage',
                'refund_amount' => $pieceRefund,
            ]],
        ])->assertCreated();
        $secondDraft->assertJsonPath('data.visit.due_amount', $due)
            ->assertJsonPath('data.visit.shipping_refund_by_reason', $shipping > 0
                ? ['store_error' => $shipping, 'arrival_damage' => $shipping]
                : [])
            ->assertJsonPath('data.visit.shipping_due_amount', $shipping);
        $secondVisitId = $secondDraft->json('data.visit.id');
        $this->getJson('/api/store-manager/return-visits')->assertOk()->assertJsonPath('data.drafts.0.due_amount', $due);
        if ($pieceRefund === 0) {
            $this->postJson('/api/store-manager/return-visits/'.$secondVisitId.'/confirm', ['actual_paid' => 0])->assertUnprocessable();
        }
        $this->postJson('/api/store-manager/return-visits/'.$secondVisitId.'/confirm', [
            'preview_fingerprint' => $secondDraft->json('data.visit.preview_fingerprint'),
            ...($pieceRefund === 0 ? ['actual_paid' => $paid] : []),
        ])
            ->assertOk()
            ->assertJsonPath('data.visit.merchandise_due_amount', 100)
            ->assertJsonPath('data.visit.shipping_due_amount', $shipping)
            ->assertJsonPath('data.visit.shipping_refund_by_reason', [])
            ->assertJsonPath('data.visit.due_amount', $due)
            ->assertJsonPath('data.visit.actual_paid', $paid);

        $this->assertSame(1, (int) $firstBalance->fresh()->quantity);
        $this->assertSame(1, (int) $secondBalance->fresh()->quantity);
        $this->assertSame($shipping > 0, DB::table('customer_return_visits')->where('id', $secondVisitId)->whereNotNull('shipping_claimed_at')->exists());
        $this->assertSame(50.0 + $paid, (float) DB::table('customer_return_visits')->where('cart_id', $order->id)->where('status', 'confirmed')->sum('actual_paid'));
        $this->assertSame(2, DB::table('customer_return_unit_acceptances')->where('product_cart_id', $line->id)->count());

        $this->signInPortal($secondManager)->postJson('/api/store-manager/return-visits/'.$secondVisitId.'/confirm', ['actual_paid' => 0])
            ->assertOk()
            ->assertJsonPath('data.visit.actual_paid', $paid);
        $this->assertSame(1, (int) $secondBalance->fresh()->quantity);
        $this->assertSame(1, TreasuryMovement::query()->where('store_id', $secondBranch->id)->where('source_type', 'customer_return')->count());
    }

    public function test_discounted_unit_refunds_conserve_saved_cents_across_visits_and_branches(): void
    {
        [$firstManager, , $firstBranch] = $this->createStoreManagerWithStore('cents-first-branch@example.com', 'Cents First Branch');
        [$secondManager, , $secondBranch] = $this->createStoreManagerWithStore('cents-second-branch@example.com', 'Cents Second Branch');
        [, $customer] = $this->createCustomer('cents-return-customer@example.com');
        $product = $this->createLegacyProduct($firstBranch, 'Discounted Unit Bowl', oldPrice: 100, newPrice: 100, amount: 0);
        $firstBalance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $firstBranch->id,
            'quantity' => 0,
            'reserved_quantity' => 0,
        ]);
        $secondBalance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $secondBranch->id,
            'quantity' => 0,
            'reserved_quantity' => 0,
        ]);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-RET-CENTS-SPLIT',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => 2,
            'total_price_after_coupon' => '1.01',
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 2,
            'product_snapshot' => ['product_id' => $product->id, 'name' => 'Discounted Unit Bowl', 'price' => '1.00'],
        ]);

        foreach ([[$firstManager, $firstBranch], [$secondManager, $secondBranch]] as [$manager, $branch]) {
            TreasuryMovement::query()->create([
                'store_id' => $branch->id,
                'movement_type' => 'opening_balance',
                'source_type' => 'test_fixture',
                'source_id' => $branch->id,
                'signed_amount' => 2,
                'recorded_by_user_id' => $manager->id,
                'posted_at' => now(),
            ]);
        }

        $firstDraft = $this->signInPortal($firstManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'accepted_sellable',
                'reason' => 'customer_preference',
            ]],
        ])->assertCreated()
            ->assertJsonPath('data.visit.items.0.refundable_amount', 0.51);
        $firstVisitId = $firstDraft->json('data.visit.id');
        $this->postJson('/api/store-manager/return-visits/'.$firstVisitId.'/confirm')
            ->assertOk()
            ->assertJsonPath('data.visit.actual_paid', 0.51);

        $secondDraft = $this->signInPortal($secondManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 2,
                'decision' => 'accepted_sellable',
                'reason' => 'customer_preference',
            ]],
        ])->assertCreated()
            ->assertJsonPath('data.visit.items.0.refundable_amount', 0.5);
        $secondVisitId = $secondDraft->json('data.visit.id');
        $this->postJson('/api/store-manager/return-visits/'.$secondVisitId.'/confirm')
            ->assertOk()
            ->assertJsonPath('data.visit.actual_paid', 0.5);

        $this->assertSame(['0.51', '0.50'], $line->fresh()->product_snapshot['refundable_unit_prices']);
        $visitPaidCents = DB::table('customer_return_visits')
            ->whereIn('id', [$firstVisitId, $secondVisitId])
            ->orderBy('id')
            ->pluck('actual_paid')
            ->map(fn (string|int|float $amount): int => (int) round((float) $amount * 100))
            ->all();
        $this->assertSame([51, 50], $visitPaidCents);
        $movementCents = DB::table('treasury_movements')
            ->where('source_type', 'customer_return')
            ->whereIn('source_id', [$firstVisitId, $secondVisitId])
            ->pluck('signed_amount')
            ->map(fn (string|int|float $amount): int => (int) round(abs((float) $amount) * 100))
            ->all();
        $this->assertSame(101, array_sum($movementCents));
        $this->assertSame(1, (int) $firstBalance->fresh()->quantity);
        $this->assertSame(1, (int) $secondBalance->fresh()->quantity);
        $this->assertSame(2, DB::table('customer_return_unit_acceptances')->where('product_cart_id', $line->id)->count());
    }

    public function test_saved_refundable_unit_values_must_match_the_order_net_total(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('inconsistent-allocation-branch@example.com', 'Inconsistent Allocation Branch');
        [, $customer] = $this->createCustomer('inconsistent-allocation-customer@example.com');
        $product = $this->createLegacyProduct($branch, 'Inconsistent Allocation Vase', oldPrice: 100, newPrice: 100, amount: 0);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-RET-BAD-ALLOCATION',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => 2,
            'total_price_after_coupon' => '1.01',
        ]);
        ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 2,
            'product_snapshot' => [
                'product_id' => $product->id,
                'name' => 'Inconsistent Allocation Vase',
                'price' => '1.00',
                'refundable_unit_prices' => ['0.51', '0.51'],
            ],
        ]);

        $this->signInPortal($manager)->getJson('/api/store-manager/return-orders?order_number='.$order->order_number)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('order_number');
    }

    public function test_branch_can_delete_a_draft_return_visit_before_confirming(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('delete-draft-branch@example.com', 'Delete Draft Branch');
        [$order, $line] = $this->createDeliveredReturnOrder($branch, 'delete-draft-customer@example.com', 'ORD-RET-DELETE');
        $balance = StoreStockBalance::query()->create(['product_id' => $line->product_id, 'store_id' => $branch->id, 'quantity' => 3]);
        $visitId = $this->createReturnDraft($branchManager, $order, $line);

        $this->signInPortal($branchManager)->deleteJson('/api/store-manager/return-visits/'.$visitId)
            ->assertOk()
            ->assertJsonPath('data.visit_id', $visitId);

        $this->assertDatabaseMissing('customer_return_visits', ['id' => $visitId]);
        $this->assertDatabaseMissing('customer_return_visit_items', ['customer_return_visit_id' => $visitId]);
        $this->signInPortal($branchManager)->getJson('/api/store-manager/return-visits')->assertOk()->assertJsonCount(0, 'data.drafts');
        $this->assertSame(3, (int) $balance->fresh()->quantity);
        $this->assertSame(0, DB::table('treasury_movements')->count());

        // The same units can be inspected again in a new draft.
        $this->createReturnDraft($branchManager, $order, $line);
        $this->signInPortal($branchManager)->deleteJson('/api/store-manager/return-visits/'.$visitId)->assertNotFound();
    }

    public function test_a_confirmed_return_visit_cannot_be_deleted(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('delete-confirmed-branch@example.com', 'Delete Confirmed Branch');
        [$order, $line] = $this->createDeliveredReturnOrder($branch, 'delete-confirmed-customer@example.com', 'ORD-RET-DELETE-CONFIRMED');
        $visitId = $this->createReturnDraft($branchManager, $order, $line);
        $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm', [])
            ->assertOk()->assertJsonPath('data.visit.status', 'confirmed');

        $this->signInPortal($branchManager)->deleteJson('/api/store-manager/return-visits/'.$visitId)->assertStatus(409);

        $this->assertDatabaseHas('customer_return_visits', ['id' => $visitId, 'status' => 'confirmed']);
        $this->assertDatabaseHas('customer_return_visit_items', ['customer_return_visit_id' => $visitId]);
    }

    public function test_another_branch_cannot_delete_a_draft_return_visit(): void
    {
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('delete-owner-branch@example.com', 'Delete Owner Branch');
        [$otherManager] = $this->createStoreManagerWithStore('delete-other-branch@example.com', 'Delete Other Branch');
        [$order, $line] = $this->createDeliveredReturnOrder($branch, 'delete-other-customer@example.com', 'ORD-RET-DELETE-OTHER');
        $visitId = $this->createReturnDraft($branchManager, $order, $line);

        $this->signInPortal($otherManager)->deleteJson('/api/store-manager/return-visits/'.$visitId)->assertNotFound();

        $this->assertDatabaseHas('customer_return_visits', ['id' => $visitId, 'status' => 'draft']);
        $this->signInPortal($branchManager)->getJson('/api/store-manager/return-visits')->assertOk()
            ->assertJsonPath('data.drafts.0.id', $visitId);
    }

    /** @return array{0: Cart, 1: ProductCart} */
    private function createDeliveredReturnOrder($branch, string $customerEmail, string $orderNumber): array
    {
        [, $customer] = $this->createCustomer($customerEmail);
        $product = $this->createLegacyProduct($branch, 'Draft Return Bowl', oldPrice: 100, newPrice: 100, amount: 0);
        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => $orderNumber,
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => 200,
            'total_price_after_coupon' => 200,
        ]);
        $line = ProductCart::query()->create([
            'cart_id' => $order->id,
            'product_id' => $product->id,
            'count' => 2,
            'sum_price' => 200,
            'product_snapshot' => [
                'product_id' => $product->id,
                'name' => 'Draft Return Bowl',
                'price' => 100,
            ],
        ]);

        return [$order, $line];
    }

    private function createReturnDraft($manager, Cart $order, ProductCart $line): int
    {
        return (int) $this->signInPortal($manager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'rejected', 'reason' => 'other']],
        ])->assertCreated()->json('data.visit.id');
    }
}
