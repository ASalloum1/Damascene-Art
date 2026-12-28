<?php

namespace Tests\Feature\storeManagers;

use App\Models\InStoreSale;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Support\ApiPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class RestockReviewWorkflowTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_comparison_subtracts_pending_transfers_once_and_reports_sales_for_selected_period(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 15)->setTime(22, 30));
        [$requester] = $this->createStoreManagerWithStore('requester@example.com', 'Requester Branch');
        [$sourceManager] = $this->createStoreManagerWithStore('source@example.com', 'Source Branch');
        [$receiver] = $this->createStoreManagerWithStore('receiver@example.com', 'Receiver Branch');
        $admin = $this->createAdmin();
        $requesterStore = $requester->storeManager->store;
        $source = $sourceManager->storeManager->store;
        $receiverStore = $receiver->storeManager->store;
        $product = $this->createLegacyProduct($requesterStore, 'Restock Comparison Product', amount: 0);

        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $source->id,
            'quantity' => 20,
        ]);

        $this->signInPortal($requester);
        $lineId = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [['product_id' => $product->id, 'quantity' => 5]],
        ])->assertCreated()->json('data.request.lines.0.id');

        $this->signInPortal($sourceManager);
        $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $requesterStore->id,
            'product_id' => $product->id,
            'quantity' => 3,
        ])->assertCreated()->assertJsonPath('data.transfer.status', 'awaiting_sender');

        $inTransit = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $requesterStore->id,
            'product_id' => $product->id,
            'quantity' => 4,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/store-manager/transfers/'.$inTransit.'/ship', [
            'idempotency_key' => 'comparison-in-transit',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'in_transit');

        $shortage = $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $receiverStore->id,
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertCreated()->json('data.transfer.id');
        $this->postJson('/api/store-manager/transfers/'.$shortage.'/ship', [
            'idempotency_key' => 'comparison-shortage',
        ])->assertOk();
        $this->signInPortal($receiver);
        $this->postJson('/api/store-manager/transfers/'.$shortage.'/receipt', [
            'quantity' => 1,
            'idempotency_key' => 'comparison-shortage-receipt',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'shortage');

        // UTC instants bracketing the 7-day window, December 10 through 16 in Damascus.
        foreach ([
            '2026-12-09 21:00:00' => 1,
            '2026-12-09 20:59:59' => 8,
            '2026-12-05 12:00:00' => 2,
            '2026-11-05 12:00:00' => 4,
            '2026-12-16 21:00:00' => 16,
        ] as $confirmedAt => $quantity) {
            $sale = InStoreSale::query()->create([
                'store_id' => $source->id,
                'confirmed_by_user_id' => $sourceManager->id,
                'confirmation_key' => (string) Str::uuid(),
                'request_fingerprint' => hash('sha256', $confirmedAt),
                'subtotal' => 0,
                'total' => 0,
                'confirmed_at' => $confirmedAt,
            ]);
            $sale->items()->create([
                'product_id' => $product->id,
                'product_name' => $product->name,
                'quantity' => $quantity,
                'catalog_unit_price' => 1,
                'unit_price' => 1,
                'line_total' => $quantity,
            ]);
        }

        $this->signInPortal($admin);
        foreach ([7 => 1, 30 => 11, 90 => 15] as $days => $sold) {
            $comparison = $this->getJson('/api/admin/product-requests/restock/'.$lineId.'/comparison?days='.$days)
                ->assertOk()
                ->assertJsonPath('data.comparison.days', $days)
                ->json('data.comparison.locations');

            $sourceRow = collect($comparison)->firstWhere('id', $source->id);
            $this->assertSame(11, $sourceRow['available_quantity']);
            $this->assertSame(3, $sourceRow['awaiting_sender_quantity']);
            $this->assertSame(5, $sourceRow['reserved_quantity']);
            $this->assertSame($sold, $sourceRow['sales_quantity']);
        }
    }

    public function test_pending_transfer_allocations_cannot_overbook_available_stock(): void
    {
        [$sourceManager] = $this->createStoreManagerWithStore('allocation-source@example.com', 'Allocation Source');
        [$requester] = $this->createStoreManagerWithStore('allocation-target@example.com', 'Allocation Target');
        $source = $sourceManager->storeManager->store;
        $target = $requester->storeManager->store;
        $product = $this->createLegacyProduct($source, 'Allocated Product', amount: 0);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $source->id,
            'quantity' => 5,
        ]);

        $this->signInPortal($sourceManager);
        $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $target->id,
            'product_id' => $product->id,
            'quantity' => 3,
        ])->assertCreated();
        $this->postJson('/api/store-manager/transfers', [
            'to_store_id' => $target->id,
            'product_id' => $product->id,
            'quantity' => 3,
        ])->assertUnprocessable();

        $inventory = $this->getJson('/api/store-manager/transfers')->assertOk();
        $this->assertCount(1, $inventory->json('data.transfers'));
        $this->assertSame(5, $inventory->json('data.balances.0.available_quantity'));
    }

    public function test_admin_may_send_more_than_the_remaining_quantity_up_to_the_source_available_stock(): void
    {
        [$requester] = $this->createStoreManagerWithStore('over-requester@example.com', 'Over Requester');
        [$sender] = $this->createStoreManagerWithStore('over-source@example.com', 'Over Source');
        $admin = $this->createAdmin();
        $source = $sender->storeManager->store;
        $product = $this->createLegacyProduct($requester->storeManager->store, 'Over Sent Product', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $source->id, 'quantity' => 10]);

        $this->signInPortal($requester);
        $lineId = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [['product_id' => $product->id, 'quantity' => 3]],
        ])->assertCreated()->json('data.request.lines.0.id');

        $this->signInPortal($admin);
        $allocate = fn (int $quantity, string $key) => $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
            'source_store_id' => $source->id,
            'quantity' => $quantity,
            'idempotency_key' => $key,
        ]);
        $allocate(11, 'over-available')->assertUnprocessable();
        $transferId = $allocate(5, 'over-remaining')->assertCreated()->json('data.allocation.transfer.id');

        $this->signInPortal($requester);
        $line = fn (): array => $this->getJson('/api/store-manager/product-requests')->assertOk()->json('data.requests.0.lines.0');
        $this->assertSame([5, 0, 'partially_fulfilled'], [$line()['transferred_quantity'], $line()['remaining_quantity'], $line()['status']]);

        $this->signInPortal($sender);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/ship', ['idempotency_key' => 'over-shipped'])->assertOk();
        $this->signInPortal($requester);
        $this->postJson('/api/store-manager/transfers/'.$transferId.'/receipt', ['quantity' => 4, 'idempotency_key' => 'over-received'])->assertOk();
        $this->assertSame([4, 0, 'fulfilled'], [$line()['received_quantity'], $line()['remaining_quantity'], $line()['status']]);
    }

    public function test_admin_splits_a_restock_line_across_sources_and_branch_sees_actual_receipts(): void
    {
        [$requester] = $this->createStoreManagerWithStore('split-requester@example.com', 'Split Requester');
        [$firstSender] = $this->createStoreManagerWithStore('split-source-one@example.com', 'Split Source One');
        [$secondSender] = $this->createStoreManagerWithStore('split-source-two@example.com', 'Split Source Two');
        $admin = $this->createAdmin();
        $requesterStore = $requester->storeManager->store;
        $firstSource = $firstSender->storeManager->store;
        $secondSource = $secondSender->storeManager->store;
        $product = $this->createLegacyProduct($requesterStore, 'Split Restock Product', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $firstSource->id, 'quantity' => 3]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $secondSource->id, 'quantity' => 4]);

        $this->signInPortal($requester);
        $submitted = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [['product_id' => $product->id, 'quantity' => 5]],
        ])->assertCreated();
        $lineId = $submitted->json('data.request.lines.0.id');

        $this->signInPortal($admin);
        $firstAllocation = $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
            'source_store_id' => $firstSource->id,
            'quantity' => 3,
            'idempotency_key' => 'restock-split-first',
        ])->assertCreated()
            ->assertJsonPath('data.allocation.transfer.status', 'awaiting_sender')
            ->json('data.allocation');
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
            'source_store_id' => $firstSource->id,
            'quantity' => 3,
            'idempotency_key' => 'restock-split-first',
        ])->assertOk()
            ->assertJsonPath('data.allocation.replayed', true)
            ->assertJsonPath('data.allocation.transfer.id', $firstAllocation['transfer']['id']);
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
            'source_store_id' => $firstSource->id,
            'quantity' => 2,
            'idempotency_key' => 'restock-split-first',
        ])->assertStatus(409);
        $secondAllocation = $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
            'source_store_id' => $secondSource->id,
            'quantity' => 2,
            'idempotency_key' => 'restock-split-second',
        ])->assertCreated()->json('data.allocation');
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
            'source_store_id' => $secondSource->id,
            'quantity' => 3,
            'idempotency_key' => 'restock-split-overbook',
        ])->assertUnprocessable();
        // 4 in stock, 2 already awaiting this sender: only 2 more can be planned.

        $this->signInPortal($firstSender);
        // The transfer card names its linked request and creator (#130 transfers design).
        $card = collect($this->getJson('/api/store-manager/transfers')->assertOk()->json('data.transfers'))
            ->firstWhere('id', $firstAllocation['transfer']['id']);
        $this->assertSame($submitted->json('data.request.number'), $card['request_number']);
        $this->assertSame(ApiPresenter::fullName($admin->first_name, $admin->last_name), $card['creator_name']);
        $this->postJson('/api/store-manager/transfers/'.$firstAllocation['transfer']['id'].'/ship', [
            'idempotency_key' => 'restock-split-first-shipped',
        ])->assertOk();
        $this->signInPortal($requester);
        $this->postJson('/api/store-manager/transfers/'.$firstAllocation['transfer']['id'].'/receipt', [
            'quantity' => 3,
            'idempotency_key' => 'restock-split-first-received',
        ])->assertOk();

        $this->signInPortal($secondSender);
        $this->postJson('/api/store-manager/transfers/'.$secondAllocation['transfer']['id'].'/ship', [
            'idempotency_key' => 'restock-split-second-shipped',
        ])->assertOk();
        $this->signInPortal($requester);
        $this->postJson('/api/store-manager/transfers/'.$secondAllocation['transfer']['id'].'/receipt', [
            'quantity' => 2,
            'idempotency_key' => 'restock-split-second-received',
        ])->assertOk();

        $line = $this->getJson('/api/store-manager/product-requests')
            ->assertOk()
            ->json('data.requests.0.lines.0');
        $this->assertSame('fulfilled', $line['status']);
        $this->assertSame(5, $line['received_quantity']);
        $this->assertCount(2, $line['allocations']);
        $this->assertNotContains(null, collect($line['allocations'])->pluck('source.kind')->all(), 'the page names the warehouse and the online store by their kind');
        $this->assertSame(['received', 'received'], collect($line['allocations'])->pluck('transfer.status')->all());
        $this->assertContains('receipt', collect($line['allocations'][0]['transfer']['events'])->pluck('type')->all());
        $this->assertSame(['transfer_created', 'transfer_created'], collect($line['events'])->pluck('action')->all());
    }

    public function test_admin_can_mark_a_line_awaiting_purchase_and_reopen_it_with_a_visible_history(): void
    {
        [$requester] = $this->createStoreManagerWithStore('purchase-requester@example.com', 'Purchase Requester');
        $admin = $this->createAdmin();
        $store = $requester->storeManager->store;
        $product = $this->createLegacyProduct($store, 'Awaiting Purchase Product', amount: 0);

        $this->signInPortal($requester);
        $lineId = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [['product_id' => $product->id, 'quantity' => 4]],
        ])->assertCreated()->json('data.request.lines.0.id');

        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/awaiting-purchase', [
            'idempotency_key' => 'restock-awaiting-purchase',
        ])->assertCreated()->assertJsonPath('data.line.status', 'awaiting_purchase');
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/awaiting-purchase', [
            'idempotency_key' => 'restock-awaiting-purchase',
        ])->assertOk()->assertJsonPath('data.line.replayed', true);
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/reopen', [
            'idempotency_key' => 'restock-reopen-after-purchase',
        ])->assertCreated()->assertJsonPath('data.line.status', 'pending');

        $this->signInPortal($requester);
        $line = $this->getJson('/api/store-manager/product-requests')->assertOk()->json('data.requests.0.lines.0');
        $this->assertSame('pending', $line['status']);
        $this->assertSame(['awaiting_purchase', 'reopened'], collect($line['events'])->pluck('action')->all());
        $this->assertSame('Admin User', $line['events'][0]['actor_name']);
    }

    public function test_admin_can_close_unfulfilled_lines_with_or_without_a_reason_visible_to_the_requester(): void
    {
        [$requester] = $this->createStoreManagerWithStore('close-requester@example.com', 'Close Requester');
        $admin = $this->createAdmin();
        $store = $requester->storeManager->store;
        $firstProduct = $this->createLegacyProduct($store, 'Closed With Reason', amount: 0);
        $secondProduct = $this->createLegacyProduct($store, 'Closed Without Reason', amount: 0);

        $this->signInPortal($requester);
        $request = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [
                ['product_id' => $firstProduct->id, 'quantity' => 5],
                ['product_id' => $secondProduct->id, 'quantity' => 2],
            ],
        ])->assertCreated()->json('data.request');

        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/restock/'.$request['lines'][0]['id'].'/close', [
            'reason' => 'Supplier delivery is delayed.',
            'idempotency_key' => 'close-restock-with-reason',
        ])->assertCreated()
            ->assertJsonPath('data.line.status', 'closed')
            ->assertJsonPath('data.line.closed_quantity', 5);
        $this->postJson('/api/admin/product-requests/restock/'.$request['lines'][1]['id'].'/close', [
            'idempotency_key' => 'close-restock-without-reason',
        ])->assertCreated()
            ->assertJsonPath('data.line.status', 'closed')
            ->assertJsonPath('data.line.close_reason', null);

        $this->signInPortal($requester);
        $lines = $this->getJson('/api/store-manager/product-requests')->assertOk()->json('data.requests.0.lines');
        $this->assertSame('Supplier delivery is delayed.', $lines[0]['close_reason']);
        $this->assertSame(5, $lines[0]['closed_quantity']);
        $this->assertNull($lines[1]['close_reason']);
        $this->assertSame(2, $lines[1]['closed_quantity']);
    }

    public function test_admin_can_complete_a_manager_estimate_line_once_a_transfer_exists(): void
    {
        [$requester] = $this->createStoreManagerWithStore('estimate-requester@example.com', 'Estimate Requester');
        [$sourceManager] = $this->createStoreManagerWithStore('estimate-source@example.com', 'Estimate Source');
        $admin = $this->createAdmin();
        $requesterStore = $requester->storeManager->store;
        $source = $sourceManager->storeManager->store;
        $product = $this->createLegacyProduct($requesterStore, 'Manager Estimate Product', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $source->id, 'quantity' => 4]);

        $this->signInPortal($requester);
        $lineId = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [['product_id' => $product->id]],
        ])->assertCreated()->json('data.request.lines.0.id');

        $this->signInPortal($admin);
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/complete', [
            'idempotency_key' => 'estimate-complete-without-transfer',
        ])->assertStatus(409);
        $allocation = $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
            'source_store_id' => $source->id,
            'quantity' => 2,
            'idempotency_key' => 'estimate-allocation',
        ])->assertCreated()->json('data.allocation');
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/awaiting-purchase', [
            'idempotency_key' => 'estimate-awaiting-purchase',
        ])->assertCreated();
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/complete', [
            'idempotency_key' => 'estimate-complete-while-awaiting-purchase',
        ])->assertStatus(409);
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/reopen', [
            'idempotency_key' => 'estimate-reopen',
        ])->assertCreated()->assertJsonPath('data.line.status', 'partially_fulfilled');
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/complete', [
            'idempotency_key' => 'estimate-complete',
        ])->assertCreated()->assertJsonPath('data.line.status', 'fulfilled');
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/complete', [
            'idempotency_key' => 'estimate-complete',
        ])->assertOk()->assertJsonPath('data.line.replayed', true);
        $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/complete', [
            'idempotency_key' => 'estimate-complete-again',
        ])->assertStatus(409);

        $this->signInPortal($sourceManager);
        $this->postJson('/api/store-manager/transfers/'.$allocation['transfer']['id'].'/ship', [
            'idempotency_key' => 'estimate-shipped',
        ])->assertOk();
        $this->signInPortal($requester);
        $this->postJson('/api/store-manager/transfers/'.$allocation['transfer']['id'].'/receipt', [
            'quantity' => 2,
            'idempotency_key' => 'estimate-received',
        ])->assertOk();
        $this->getJson('/api/store-manager/product-requests')
            ->assertOk()
            ->assertJsonPath('data.requests.0.lines.0.status', 'fulfilled')
            ->assertJsonPath('data.requests.0.lines.0.received_quantity', 2)
            ->assertJsonPath('data.requests.0.lines.0.events.3.action', 'completed');
    }

    public function test_only_admins_can_review_restock_lines_while_requesters_keep_read_only_history(): void
    {
        [$requester] = $this->createStoreManagerWithStore('restock-auth-requester@example.com', 'Restock Auth Branch');
        $admin = $this->createAdmin();
        $onlineManager = $this->createOnlineManager();
        $store = $requester->storeManager->store;
        $product = $this->createLegacyProduct($store, 'Restock Authorization Product', amount: 0);

        $this->signInPortal($requester);
        $lineId = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [['product_id' => $product->id, 'quantity' => 3]],
        ])->assertCreated()->json('data.request.lines.0.id');
        $this->getJson('/api/store-manager/product-requests')
            ->assertOk()
            ->assertJsonPath('data.requests.0.lines.0.id', $lineId)
            ->assertJsonPath('data.requests.0.lines.0.events', []);

        foreach ([$requester, $onlineManager] as $nonAdmin) {
            $this->signInPortal($nonAdmin);
            $this->getJson('/api/admin/product-requests/restock/'.$lineId.'/comparison')->assertForbidden();
            $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/awaiting-purchase', [
                'idempotency_key' => 'unauthorized-restock-review-'.$nonAdmin->id,
            ])->assertForbidden();
            $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
                'source_store_id' => $store->id,
                'quantity' => 1,
                'idempotency_key' => 'unauthorized-restock-allocation-'.$nonAdmin->id,
            ])->assertForbidden();
        }

        $this->signInPortal($admin);
        $this->getJson('/api/admin/product-requests/restock/'.$lineId.'/comparison')->assertOk();
    }

    public function test_partial_receipt_and_shortage_remain_visible_and_reserved_once(): void
    {
        [$requester] = $this->createStoreManagerWithStore('shortage-requester@example.com', 'Shortage Requester');
        [$sourceManager] = $this->createStoreManagerWithStore('shortage-source@example.com', 'Shortage Source');
        $admin = $this->createAdmin();
        $requesterStore = $requester->storeManager->store;
        $source = $sourceManager->storeManager->store;
        $product = $this->createLegacyProduct($requesterStore, 'Restock Shortage Product', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $source->id, 'quantity' => 8]);

        $this->signInPortal($requester);
        $lineId = $this->postJson('/api/store-manager/product-requests', [
            'type' => 'restock',
            'items' => [['product_id' => $product->id, 'quantity' => 4]],
        ])->assertCreated()->json('data.request.lines.0.id');
        $this->signInPortal($admin);
        $allocation = $this->postJson('/api/admin/product-requests/restock/'.$lineId.'/allocations', [
            'source_store_id' => $source->id,
            'quantity' => 4,
            'idempotency_key' => 'restock-shortage-allocation',
        ])->assertCreated()->json('data.allocation');

        $this->signInPortal($sourceManager);
        $this->postJson('/api/store-manager/transfers/'.$allocation['transfer']['id'].'/ship', [
            'idempotency_key' => 'restock-shortage-shipped',
        ])->assertOk();
        $this->signInPortal($requester);
        $this->postJson('/api/store-manager/transfers/'.$allocation['transfer']['id'].'/receipt', [
            'quantity' => 2,
            'idempotency_key' => 'restock-shortage-partial-receipt',
        ])->assertOk()->assertJsonPath('data.transfer.status', 'shortage');

        $line = $this->getJson('/api/store-manager/product-requests')->assertOk()->json('data.requests.0.lines.0');
        $this->assertSame('partially_fulfilled', $line['status']);
        $this->assertSame(2, $line['received_quantity']);
        $this->assertSame(2, $line['outstanding_quantity']);
        $this->assertSame('shortage', $line['allocations'][0]['transfer']['status']);
        $this->assertContains('receipt', collect($line['allocations'][0]['transfer']['events'])->pluck('type')->all());

        $comparison = $this->signInPortal($admin)
            ->getJson('/api/admin/product-requests/restock/'.$lineId.'/comparison?days=30')
            ->assertOk()
            ->json('data.comparison.locations');
        $sourceRow = collect($comparison)->firstWhere('id', $source->id);
        $this->assertSame(6, $sourceRow['quantity']);
        $this->assertSame(4, $sourceRow['available_quantity']);
        $this->assertSame(2, $sourceRow['reserved_quantity']);
        $this->assertSame(0, $sourceRow['awaiting_sender_quantity']);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'restock-online-manager@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}
