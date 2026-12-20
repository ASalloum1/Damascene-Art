<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreStockBalance;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DailyStockLogSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_daily_log_rejects_invalid_filters_instead_of_showing_another_scope(): void
    {
        $this->signInPortal($this->createAdmin('daily-filters@example.com'));
        foreach (['date=', 'date=2026-02-29', 'date=2026-2-01', 'date[]=1', 'store_id=', 'store_id[]=1', 'store_id=1.5', 'store_id=999999'] as $query) {
            $this->getJson('/api/admin/daily-log?'.$query)->assertUnprocessable()->assertJsonMissingPath('data');
        }
    }

    public function test_stock_transfer_daily_log_records_physical_deltas_only_at_counted_receipts(): void
    {
        $admin = $this->createAdmin('daily-log-admin@example.com');
        [$sender, , $source] = $this->createStoreManagerWithStore('daily-log-sender@example.com', 'Sender Branch');
        [$receiver, , $destination] = $this->createStoreManagerWithStore('daily-log-receiver@example.com', 'Receiver Branch');
        $product = $this->createLegacyProduct($source, 'Damascene Chest', amount: 0);

        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $source->id,
            'quantity' => 15,
        ]);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $destination->id,
            'quantity' => 2,
        ]);

        // Day 1: Create and ship 10 units. Per ADR 0005, shipment only reserves stock; no physical delta occurs.
        $this->travelTo(CarbonImmutable::parse('2026-11-18 10:00:00', config('app.timezone')));

        $this->signInPortal($sender);
        $transferId = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $destination->id,
            'product_id' => $product->id,
            'quantity' => 10,
        ])->assertCreated()->json('data.transfer.id');

        $this->postJson('/api/store-manager/transfers/'.$transferId.'/ship', [
            'idempotency_key' => 'daily-log-ship-10',
        ])->assertOk();

        // Day 1 daily stock log must show NO transfer movements for sender, receiver, or admin.
        $this->getJson('/api/store-manager/daily-log?date=2026-11-18')
            ->assertOk()
            ->assertJsonPath('data.timezone', 'Asia/Damascus')
            ->assertJsonCount(0, 'data.movements');

        $this->signInPortal($receiver);
        $this->getJson('/api/store-manager/daily-log?date=2026-11-18')
            ->assertOk()
            ->assertJsonCount(0, 'data.movements');

        $this->signInPortal($admin);
        $this->getJson('/api/admin/daily-log?date=2026-11-18')
            ->assertOk()
            ->assertJsonCount(0, 'data.movements');

        // Day 2: Receiver counts partial receipt of 4 units.
        $day2ReceiptAt = CarbonImmutable::parse('2026-11-19 11:30:00', config('app.timezone'));
        $this->travelTo($day2ReceiptAt);

        $this->signInPortal($receiver);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', [
            'quantity' => 4,
            'idempotency_key' => 'daily-log-receipt-4',
        ])->assertOk()
            ->assertJsonPath('data.transfer.status', 'shortage');

        // Day 1 remains empty.
        $this->signInPortal($admin);
        $this->getJson('/api/admin/daily-log?date=2026-11-18')
            ->assertOk()
            ->assertJsonCount(0, 'data.movements');

        // Day 2 sender log has -4 at Day 2 timestamp.
        $this->signInPortal($sender);
        $senderDay2 = $this->getJson('/api/store-manager/daily-log?date=2026-11-19')->assertOk();
        $senderDay2
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.type', 'transfer_out')
            ->assertJsonPath('data.movements.0.direction', 'out')
            ->assertJsonPath('data.movements.0.quantity_delta', -4)
            ->assertJsonPath('data.movements.0.store_id', $source->id)
            ->assertJsonPath('data.movements.0.occurred_at', $day2ReceiptAt->toIso8601String());

        // Day 2 receiver log has +4 at Day 2 timestamp.
        $this->signInPortal($receiver);
        $receiverDay2 = $this->getJson('/api/store-manager/daily-log?date=2026-11-19')->assertOk();
        $receiverDay2
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.type', 'transfer_in')
            ->assertJsonPath('data.movements.0.direction', 'in')
            ->assertJsonPath('data.movements.0.quantity_delta', 4)
            ->assertJsonPath('data.movements.0.store_id', $destination->id)
            ->assertJsonPath('data.movements.0.occurred_at', $day2ReceiptAt->toIso8601String());

        // Day 2 admin log (all locations) has both -4 (sender) and +4 (receiver).
        $this->signInPortal($admin);
        $adminDay2 = $this->getJson('/api/admin/daily-log?date=2026-11-19')->assertOk();
        $adminDay2->assertJsonCount(2, 'data.movements');
        $byStoreDay2 = collect($adminDay2->json('data.movements'))->keyBy('store_id');
        $this->assertSame(-4, $byStoreDay2[$source->id]['quantity_delta']);
        $this->assertSame(4, $byStoreDay2[$destination->id]['quantity_delta']);

        // Day 3: Receiver counts the remaining 6 units, completing the transfer.
        $day3ReceiptAt = CarbonImmutable::parse('2026-11-20 09:15:00', config('app.timezone'));
        $this->travelTo($day3ReceiptAt);

        $this->signInPortal($receiver);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', [
            'quantity' => 6,
            'idempotency_key' => 'daily-log-receipt-6',
        ])->assertOk()
            ->assertJsonPath('data.transfer.status', 'received');

        // Day 2 must STILL show only -4 / +4 (not overwritten by completion).
        $this->signInPortal($admin);
        $adminDay2After = $this->getJson('/api/admin/daily-log?date=2026-11-19')->assertOk();
        $adminDay2After->assertJsonCount(2, 'data.movements');
        $byStoreDay2After = collect($adminDay2After->json('data.movements'))->keyBy('store_id');
        $this->assertSame(-4, $byStoreDay2After[$source->id]['quantity_delta']);
        $this->assertSame(4, $byStoreDay2After[$destination->id]['quantity_delta']);

        // Day 3 shows only the remaining -6 / +6 at Day 3 timestamp.
        $adminDay3 = $this->getJson('/api/admin/daily-log?date=2026-11-20')->assertOk();
        $adminDay3->assertJsonCount(2, 'data.movements');
        $byStoreDay3 = collect($adminDay3->json('data.movements'))->keyBy('store_id');
        $this->assertSame(-6, $byStoreDay3[$source->id]['quantity_delta']);
        $this->assertSame(6, $byStoreDay3[$destination->id]['quantity_delta']);
        $this->assertSame($day3ReceiptAt->toIso8601String(), $byStoreDay3[$source->id]['occurred_at']);
        $this->assertSame($day3ReceiptAt->toIso8601String(), $byStoreDay3[$destination->id]['occurred_at']);

        // Admin store filter isolates sender vs destination on Day 3.
        $this->getJson('/api/admin/daily-log?date=2026-11-20&store_id='.$source->id)
            ->assertOk()
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.quantity_delta', -6);
        $this->getJson('/api/admin/daily-log?date=2026-11-20&store_id='.$destination->id)
            ->assertOk()
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.quantity_delta', 6);
    }

    public function test_confirmed_sellable_return_unit_is_logged_as_restock_on_its_acceptance_day_and_damaged_unit_is_not(): void
    {
        $admin = $this->createAdmin('daily-log-return-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('daily-log-return-branch@example.com', 'Return Branch');
        [$otherManager] = $this->createStoreManagerWithStore('daily-log-return-other@example.com', 'Other Branch');
        [, $customer] = $this->createCustomer('daily-log-return-customer@example.com');
        $product = $this->createLegacyProduct($branch, 'Inlaid Box', oldPrice: 100, newPrice: 100, amount: 0);

        $this->travelTo(CarbonImmutable::parse('2026-11-18 10:00:00', config('app.timezone')));

        $order = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'ORD-DAILY-LOG-RETURN',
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
                'name' => 'Inlaid Box',
                'price' => 100,
            ],
        ]);

        // Day 1: the branch drafts the visit; a draft moves no stock.
        $visitId = $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [
                ['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'reason' => 'store_error', 'refund_amount' => 0],
                ['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'decision' => 'accepted_damaged', 'reason' => 'arrival_damage', 'refund_amount' => 0],
            ],
        ])->assertCreated()->json('data.visit.id');

        // Day 2: confirming accepts both units; only the sellable one returns to stock.
        $acceptedAt = CarbonImmutable::parse('2026-11-19 11:30:00', config('app.timezone'));
        $this->travelTo($acceptedAt);
        $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits/'.$visitId.'/confirm')
            ->assertOk()
            ->assertJsonPath('data.visit.actual_paid', 0)
            ->assertJsonPath('data.visit.status', 'confirmed');

        // Confirmation writes created_at and accepted_at at the same instant. Move created_at to
        // another day so the log can only pass by following the acceptance time.
        DB::table('customer_return_unit_acceptances')->update(['created_at' => '2026-11-20 09:00:00']);

        $this->getJson('/api/store-manager/daily-log?date=2026-11-19')
            ->assertOk()
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.type', 'return_restock')
            ->assertJsonPath('data.movements.0.direction', 'in')
            ->assertJsonPath('data.movements.0.quantity_delta', 1)
            ->assertJsonPath('data.movements.0.product_id', $product->id)
            ->assertJsonPath('data.movements.0.store_id', $branch->id)
            ->assertJsonPath('data.movements.0.occurred_at', $acceptedAt->toIso8601String());

        // Days outside the acceptance day carry no restock.
        $this->getJson('/api/store-manager/daily-log?date=2026-11-18')
            ->assertOk()
            ->assertJsonCount(0, 'data.movements');
        $this->getJson('/api/store-manager/daily-log?date=2026-11-20')
            ->assertOk()
            ->assertJsonCount(0, 'data.movements');

        // Another branch does not see this branch's restock; the admin sees it once.
        $this->signInPortal($otherManager);
        $this->getJson('/api/store-manager/daily-log?date=2026-11-19')
            ->assertOk()
            ->assertJsonCount(0, 'data.movements');

        $this->signInPortal($admin);
        $this->getJson('/api/admin/daily-log?date=2026-11-19')
            ->assertOk()
            ->assertJsonCount(1, 'data.movements')
            ->assertJsonPath('data.movements.0.type', 'return_restock')
            ->assertJsonPath('data.movements.0.store_id', $branch->id);
    }

    public function test_approved_intake_enters_the_daily_log_on_the_review_day(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('intake-branch@example.com', 'Intake Branch');
        [$otherManager] = $this->createStoreManagerWithStore('intake-other@example.com', 'Other Branch');
        $product = $this->createLegacyProduct($branch, 'Inlaid Box', amount: 0);
        $admin = $this->createAdmin('intake-admin@example.com');

        $this->travelTo(CarbonImmutable::parse('2026-11-18 09:00:00', config('app.timezone')));
        $this->signInPortal($manager);
        $requestId = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'addition',
            'product_id' => $product->id,
            'quantity' => 3,
        ])->assertCreated()->json('data.request.id');

        $reviewedAt = CarbonImmutable::parse('2026-11-19 14:15:00', config('app.timezone'));
        $this->travelTo($reviewedAt);
        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$requestId.'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'approved');

        // A later reviewer sees the committed decision; the intake keeps its review day.
        $this->travelTo(CarbonImmutable::parse('2026-11-20 10:00:00', config('app.timezone')));
        $this->signInPortal($this->createAdmin('intake-late-admin@example.com'));
        $this->postJson('/api/admin/product-requests/'.$requestId.'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'approved');

        $this->assertCount(0, $this->intakeMovements('/api/admin/daily-log?date=2026-11-18'));
        $this->assertCount(0, $this->intakeMovements('/api/admin/daily-log?date=2026-11-20'));

        $intakes = $this->intakeMovements('/api/admin/daily-log?date=2026-11-19');
        $this->assertCount(1, $intakes);
        $this->assertSame('in', $intakes[0]['direction']);
        $this->assertSame(3, $intakes[0]['quantity_delta']);
        $this->assertSame($product->id, $intakes[0]['product_id']);
        $this->assertSame($branch->id, $intakes[0]['store_id']);
        $this->assertSame($reviewedAt->toIso8601String(), $intakes[0]['occurred_at']);

        $this->signInPortal($manager);
        $this->assertCount(1, $this->intakeMovements('/api/store-manager/daily-log?date=2026-11-19'));

        $this->signInPortal($otherManager);
        $this->assertCount(0, $this->intakeMovements('/api/store-manager/daily-log?date=2026-11-19'));
    }

    public function test_intake_linked_to_an_existing_card_enters_the_daily_log_on_the_review_day(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$manager, , $branch] = $this->createStoreManagerWithStore('link-branch@example.com', 'Link Branch');
        [$otherManager] = $this->createStoreManagerWithStore('link-other@example.com', 'Other Link Branch');
        $product = $this->createLegacyProduct($branch, 'Brass Lantern', amount: 0);
        $admin = $this->createAdmin('link-admin@example.com');

        $this->travelTo(CarbonImmutable::parse('2026-11-18 09:00:00', config('app.timezone')));
        $this->signInPortal($manager);
        $requestId = $this->post('/api/store-manager/product-requests', [
            'type' => 'addition',
            'name' => 'Brass lantern duplicate',
            'details' => 'Pierced brass, 30 cm',
            'price' => 180,
            'quantity' => 4,
            'images' => [UploadedFile::fake()->image('lantern.png')],
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.request.id');

        $reviewedAt = CarbonImmutable::parse('2026-11-19 16:40:00', config('app.timezone'));
        $this->travelTo($reviewedAt);
        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$requestId.'/review', [
            'decision' => 'link',
            'linked_product_id' => $product->id,
        ])->assertOk()->assertJsonPath('data.request.status', 'linked');

        $this->assertCount(0, $this->intakeMovements('/api/admin/daily-log?date=2026-11-18'));
        $intakes = $this->intakeMovements('/api/admin/daily-log?date=2026-11-19');
        $this->assertCount(1, $intakes);
        $this->assertSame(4, $intakes[0]['quantity_delta']);
        // The request proposed a new card, so the stock lands on the card it was linked to.
        $this->assertSame($product->id, $intakes[0]['product_id']);
        $this->assertSame('Brass Lantern', $intakes[0]['product_name']);
        $this->assertSame($branch->id, $intakes[0]['store_id']);
        $this->assertSame($reviewedAt->toIso8601String(), $intakes[0]['occurred_at']);

        $this->signInPortal($manager);
        $this->assertCount(1, $this->intakeMovements('/api/store-manager/daily-log?date=2026-11-19'));
        $this->signInPortal($otherManager);
        $this->assertCount(0, $this->intakeMovements('/api/store-manager/daily-log?date=2026-11-19'));
    }

    public function test_direct_addition_enters_the_daily_log_on_the_day_it_is_recorded(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore('direct-branch@example.com', 'Direct Branch');
        $product = $this->createLegacyProduct($branch, 'Mother-of-pearl Tray', amount: 0);
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();

        $recordedAt = CarbonImmutable::parse('2026-11-18 21:05:00', config('app.timezone'));
        $this->travelTo($recordedAt);
        $this->signInPortal($this->createAdmin('direct-admin@example.com'));
        $this->postJson('/api/admin/product-requests/direct-add', [
            'store_id' => $warehouse->id,
            'product_id' => $product->id,
            'quantity' => 7,
        ])->assertCreated()->assertJsonPath('data.request.decision', 'direct_add');

        $this->getJson('/api/admin/daily-log')->assertOk()
            ->assertJsonPath('data.date', '2026-11-19')
            ->assertJsonPath('data.timezone', 'Asia/Damascus')
            ->assertJsonCount(1, 'data.movements');
        $this->getJson('/api/admin/daily-log?date=2026-11-18')->assertOk()->assertJsonCount(0, 'data.movements');
        $intakes = $this->intakeMovements('/api/admin/daily-log?date=2026-11-19&store_id='.$warehouse->id);
        $this->assertCount(1, $intakes);
        $this->assertSame(7, $intakes[0]['quantity_delta']);
        $this->assertSame($warehouse->id, $intakes[0]['store_id']);
        $this->assertSame($recordedAt->toIso8601String(), $intakes[0]['occurred_at']);
    }

    public function test_daily_log_leaves_out_requests_that_add_no_stock(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore('no-stock-branch@example.com', 'No Stock Branch');
        $product = $this->createLegacyProduct($branch, 'Damascene Vase', amount: 0);
        $admin = $this->createAdmin('no-stock-admin@example.com');

        $this->travelTo(CarbonImmutable::parse('2026-11-19 09:00:00', config('app.timezone')));
        $this->signInPortal($manager);
        $submit = fn (array $payload): int => $this->postJson('/api/store-manager/product-requests', $payload)
            ->assertCreated()
            ->json('data.request.id');
        $submit(['type' => 'addition', 'product_id' => $product->id, 'quantity' => 2]);
        $rejectedId = $submit(['type' => 'addition', 'product_id' => $product->id, 'quantity' => 6]);
        // A card change may carry a quantity, but its approval changes no location balance.
        $cardChangeId = $submit(['type' => 'modification', 'product_id' => $product->id, 'name' => 'Damascene Vase, large', 'quantity' => 5]);

        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/'.$rejectedId.'/review', [
            'decision' => 'reject',
            'rejection_reason' => 'The count does not match the delivery note.',
        ])->assertOk()->assertJsonPath('data.request.status', 'rejected');
        $this->postJson('/api/admin/product-requests/'.$cardChangeId.'/review', ['decision' => 'approve'])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'approved');

        $this->assertCount(0, $this->intakeMovements('/api/admin/daily-log?date=2026-11-19'));
    }

    /** @return list<array<string, mixed>> */
    private function intakeMovements(string $url): array
    {
        return collect($this->getJson($url)->assertOk()->json('data.movements'))
            ->where('type', 'stock_intake')
            ->values()
            ->all();
    }
}
