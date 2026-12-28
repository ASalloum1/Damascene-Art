<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ReturnRequestWorkflowSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_return_numbers_preserve_stored_values_and_use_the_purchase_day_for_backfills(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 15)->setTime(21, 30));
        [$user, $customer] = $this->createCustomer();
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();
        $product = $this->createLegacyProduct($branch);
        $saved = $this->deliveredOrder($customer->id, 'ORD-20261215-9876', $product->id, $product->name, 1, 120);
        $legacy = $this->deliveredOrder($customer->id, null, $product->id, $product->name, 1, 120);

        $this->travel(2)->days();
        foreach ([$saved->id => 'ORD-20261215-9876', $legacy->id => sprintf('ORD-20261216-%04d', $legacy->id)] as $id => $number) {
            $lineId = Cart::findOrFail($id)->productCarts()->sole()->id;
            $this->signInPortal($user)->postJson('/api/customers/orders/'.$id.'/return-requests', [
                'items' => [['product_cart_id' => $lineId, 'unit_ordinal' => 1, 'reason' => 'arrival_damage']],
            ])->assertCreated();
            $this->assertDatabaseHas('carts', ['id' => $id, 'order_number' => $number]);
            $this->signInPortal($manager)->getJson('/api/store-manager/return-orders?order_number='.$number)
                ->assertOk()->assertJsonPath('data.order.order_number', $number);
            $this->signInPortal($admin)->getJson('/api/admin/orders?search='.$number)
                ->assertOk()->assertJsonCount(1, 'data.orders')->assertJsonPath('data.orders.0.id', $id)
                ->assertJsonPath('data.orders.0.order_number', $number);
        }
    }

    public function test_customer_can_request_a_return_for_selected_delivered_units_without_stock_or_cash_effects(): void
    {
        [$customerUser, $customer] = $this->createCustomer('optional-return@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('optional-return-branch@example.com', 'Optional Return Branch');
        $product = $this->createLegacyProduct($branch, 'Requested Return Vase', oldPrice: 100, newPrice: 100, amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 4,
            'reserved_quantity' => 1,
        ]);
        $order = $this->deliveredOrder($customer->id, 'ORD-REQUEST-001', $product->id, 'Requested Return Vase', 2, 200);
        $line = $order->productCarts()->firstOrFail();
        $line->update(['product_snapshot' => [...$line->product_snapshot, 'english_name' => 'Return Vase']]);

        $order->update(['status' => 'shipped']);
        $this->signInPortal($customerUser)->postJson('/api/customers/orders/'.$order->id.'/return-requests', [
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'reason' => 'arrival_damage']],
        ])->assertStatus(422);
        $order->update(['status' => 'completed']);

        $requestResponse = $this->signInPortal($customerUser)->postJson('/api/customers/orders/'.$order->id.'/return-requests', [
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 2,
                'reason' => 'arrival_damage',
                'note' => 'The second unit arrived chipped.',
            ]],
        ])->assertCreated()
            ->assertJsonPath('data.request.order', ['id' => $order->id, 'order_number' => 'ORD-REQUEST-001'])
            ->assertJsonPath('data.request.items.0.product.english_name', 'Return Vase')
            ->assertJsonPath('data.request.status', 'open')
            ->assertJsonPath('data.request.items.0.unit_ordinal', 2)
            ->assertJsonPath('data.request.items.0.reason', 'arrival_damage')
            ->assertJsonPath('data.request.items.0.note', 'The second unit arrived chipped.');

        $reference = $requestResponse->json('data.request.reference_code');
        $this->assertMatchesRegularExpression('/^RET-[A-Z0-9-]+$/', $reference);
        $this->assertSame(4, (int) $balance->fresh()->quantity);
        $this->assertSame(0, TreasuryMovement::query()->count());

        $this->getJson('/api/customers/orders/'.$order->id)
            ->assertOk()
            ->assertJsonPath('data.order.return_request.reference_code', $reference)
            ->assertJsonPath('data.order.return_request.items.0.product_cart_id', $line->id);

        $branchLookup = $this->signInPortal($branchManager)->getJson('/api/store-manager/return-orders?order_number='.$order->order_number);
        $branchLookup->assertOk()
            ->assertJsonPath('data.order.return_request.reference_code', $reference)
            ->assertJsonPath('data.order.return_request.items.0.unit_ordinal', 2);
        $this->assertStringNotContainsString('optional-return@example.com', $branchLookup->getContent());

        $requestId = $requestResponse->json('data.request.id');
        $requestItemId = $requestResponse->json('data.request.items.0.id');
        $draft = $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number, 'return_request_id' => $requestId,
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 2, 'decision' => 'rejected', 'reason' => 'other', 'return_request_item_id' => $requestItemId]],
        ])->assertCreated();
        DB::table('customer_return_request_items')->where('id', $requestItemId)->update(['status' => 'retained']);
        $this->postJson('/api/store-manager/return-visits/'.$draft->json('data.visit.id').'/confirm', ['actual_paid' => 0])->assertStatus(422);
        $this->assertDatabaseHas('customer_return_request_items', ['id' => $requestItemId, 'status' => 'retained']);
    }

    #[TestWith([1, 'returned', 'closed'])]
    #[TestWith([2, 'completed', 'open'])]
    public function test_confirmation_receives_only_matching_units_requested_after_the_draft(int $quantity, string $orderStatus, string $requestStatus): void
    {
        [$user, $customer] = $this->createCustomer('late-request@example.com');
        [$manager, , $branch] = $this->createStoreManagerWithStore('late-branch@example.com', 'Return Branch');
        $product = $this->createLegacyProduct($branch, 'Return Cup', oldPrice: 80, newPrice: 80, amount: 0);
        $order = $this->deliveredOrder($customer->id, 'ORD-LATE-REQUEST', $product->id, 'Return Cup', $quantity, 80 * $quantity);
        $line = $order->productCarts()->firstOrFail();
        $units = array_map(fn (int $ordinal) => [
            'product_cart_id' => $line->id, 'unit_ordinal' => $ordinal, 'reason' => 'customer_preference',
        ], range(1, $quantity));

        $visit = $this->signInPortal($manager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'items' => [$units[0] + ['decision' => 'accepted_sellable', 'refund_amount' => 0]],
        ])->assertCreated()->json('data.visit.id');
        $path = '/api/customers/orders/'.$order->id;
        $this->signInPortal($user)->postJson($path.'/return-requests', ['items' => $units])->assertCreated();
        $this->signInPortal($manager)->postJson('/api/store-manager/return-visits/'.$visit.'/confirm')->assertOk();

        $response = $this->signInPortal($user)->getJson($path)->assertOk()
            ->assertJsonPath('data.order.status', $orderStatus)
            ->assertJsonPath('data.order.return_request.items.0.status', 'received')
            ->assertJsonPath('data.order.return_request.status', $requestStatus);
        if ($quantity === 2) {
            $response->assertJsonPath('data.order.return_request.items.1.status', 'requested');
        }
    }

    public function test_online_manager_can_find_request_by_order_number_and_close_a_retained_promised_unit(): void
    {
        [$customerUser, $customer] = $this->createCustomer('promise-return@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('promise-return-branch@example.com', 'Promise Return Branch');
        $product = $this->createLegacyProduct($branch, 'Promised Return Cup', oldPrice: 80, newPrice: 80, amount: 0);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $branch->id,
            'quantity' => 0,
            'reserved_quantity' => 0,
        ]);
        $order = $this->deliveredOrder($customer->id, 'ORD-REQUEST-PROMISE', $product->id, 'Promised Return Cup', 1, 80);
        $line = $order->productCarts()->firstOrFail();
        $requestId = $this->signInPortal($customerUser)->postJson('/api/customers/orders/'.$order->id.'/return-requests', [
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'reason' => 'customer_preference',
            ]],
        ])->assertCreated()->json('data.request.id');
        $requestItemId = DB::table('customer_return_request_items')->where('customer_return_request_id', $requestId)->value('id');

        $draft = $this->signInPortal($branchManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'return_request_id' => $requestId,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'promised',
                'reason' => 'customer_preference',
                'note' => 'Customer will bring the cup next week.',
                'return_request_item_id' => $requestItemId,
            ]],
        ])->assertCreated();
        $promiseItemId = $draft->json('data.visit.items.0.id');
        $onlineManager = $this->createOnlineManager();
        $this->signInPortal($onlineManager)->postJson('/api/online-manager/return-followups/'.$promiseItemId.'/close', ['note' => 'Too early'])->assertNotFound();
        $this->signInPortal($branchManager);
        $this->postJson('/api/store-manager/return-visits/'.$draft->json('data.visit.id').'/confirm', ['actual_paid' => 0])->assertOk();
        $this->assertDatabaseHas('customer_return_request_items', ['id' => $requestItemId, 'status' => 'promised']);
        $this->assertSame(0, TreasuryMovement::query()->count());

        $product->update(['new_price' => 60]);
        $this->signInPortal($onlineManager)->getJson('/api/online-manager/return-requests?q='.$order->order_number)
            ->assertOk()
            ->assertJsonPath('data.requests.0.reference_code', $draft->json('data.visit.return_request.reference_code'))
            ->assertJsonPath('data.requests.0.order.order_number', $order->order_number)
            ->assertJsonPath('data.open_promises.0.id', $promiseItemId)
            ->assertJsonPath('data.requests_total', 1)->assertJsonPath('data.open_promises_total', 1)
            ->assertJsonPath('data.open_promises.0.gross_unit_amount', 80)
            ->assertJsonPath('data.total_actual_paid', 0);

        $this->postJson('/api/online-manager/return-followups/'.$promiseItemId.'/close', ['note' => 'Customer confirmed they are keeping it.'])
            ->assertOk()
            ->assertJsonPath('data.followup.promise_resolution', 'retained');

        $this->assertDatabaseHas('customer_return_request_items', ['id' => $requestItemId, 'status' => 'retained']);
        $this->assertDatabaseHas('customer_return_requests', ['id' => $requestId, 'status' => 'closed']);
        $this->assertDatabaseHas('customer_return_visit_items', [
            'id' => $promiseItemId,
            'promise_resolution' => 'retained',
            'promise_resolved_by_user_id' => $onlineManager->id,
        ]);

        $this->signInPortal($branchManager)->getJson('/api/store-manager/return-orders?order_number='.$order->order_number)
            ->assertOk()
            ->assertJsonPath('data.order.items.0.units.0.available_for_return', true);
    }

    public function test_a_promised_unit_can_be_fulfilled_at_a_different_branch_once(): void
    {
        [$customerUser, $customer] = $this->createCustomer('fulfilled-promise-customer@example.com');
        [$firstManager, , $firstBranch] = $this->createStoreManagerWithStore('fulfilled-promise-first@example.com', 'Promise First Branch');
        [$secondManager, , $secondBranch] = $this->createStoreManagerWithStore('fulfilled-promise-second@example.com', 'Promise Second Branch');
        $product = $this->createLegacyProduct($firstBranch, 'Promised Return Bowl', oldPrice: 80, newPrice: 80, amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $secondBranch->id,
            'quantity' => 0,
            'reserved_quantity' => 0,
        ]);
        // Two units, so receiving the promised one leaves the order delivered (#297 decision 2) and the stale draft below meets the promise checks.
        $order = $this->deliveredOrder($customer->id, 'ORD-REQUEST-FULFILLED', $product->id, 'Promised Return Bowl', 2, 160);
        $line = $order->productCarts()->firstOrFail();
        $request = $this->signInPortal($customerUser)->postJson('/api/customers/orders/'.$order->id.'/return-requests', [
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'reason' => 'customer_preference',
            ]],
        ])->assertCreated();
        $requestId = $request->json('data.request.id');
        $requestItemId = DB::table('customer_return_request_items')->where('customer_return_request_id', $requestId)->value('id');

        $promiseDraft = $this->signInPortal($firstManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'return_request_id' => $requestId,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'promised',
                'reason' => 'customer_preference',
                'return_request_item_id' => $requestItemId,
            ]],
        ])->assertCreated();
        $promiseItemId = $promiseDraft->json('data.visit.items.0.id');
        $this->postJson('/api/store-manager/return-visits/'.$promiseDraft->json('data.visit.id').'/confirm', ['actual_paid' => 0])->assertOk();

        $receiptDraft = $this->signInPortal($secondManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number,
            'return_request_id' => $requestId,
            'items' => [[
                'product_cart_id' => $line->id,
                'unit_ordinal' => 1,
                'decision' => 'accepted_sellable',
                'refund_amount' => 0,
                'reason' => 'customer_preference',
                'fulfills_visit_item_id' => $promiseItemId,
                'return_request_item_id' => $requestItemId,
            ]],
        ])->assertCreated();
        $receiptVisitId = $receiptDraft->json('data.visit.id');
        $receiptItemId = $receiptDraft->json('data.visit.items.0.id');
        $this->signInPortal($firstManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number, 'return_request_id' => $requestId,
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'reason' => 'customer_preference', 'fulfills_visit_item_id' => 999999, 'return_request_item_id' => $requestItemId]],
        ])->assertStatus(422);
        $secondDraft = $this->signInPortal($firstManager)->postJson('/api/store-manager/return-visits', [
            'order_number' => $order->order_number, 'return_request_id' => $requestId,
            'items' => [['product_cart_id' => $line->id, 'unit_ordinal' => 1, 'decision' => 'accepted_sellable', 'reason' => 'customer_preference', 'fulfills_visit_item_id' => $promiseItemId, 'return_request_item_id' => $requestItemId]],
        ])->assertCreated();
        $this->signInPortal($secondManager);
        $this->postJson('/api/store-manager/return-visits/'.$receiptVisitId.'/confirm')->assertOk()->assertJsonPath('data.visit.actual_paid', 0);
        $this->signInPortal($firstManager)->getJson('/api/store-manager/return-visits')->assertOk()->assertJsonPath('data.drafts.0.preview_valid', false);
        $this->signInPortal($firstManager)->postJson('/api/store-manager/return-visits/'.$secondDraft->json('data.visit.id').'/confirm', ['preview_fingerprint' => $secondDraft->json('data.visit.preview_fingerprint')])->assertStatus(409);
        $this->signInPortal($firstManager)->postJson('/api/store-manager/return-visits/'.$secondDraft->json('data.visit.id').'/confirm', ['actual_paid' => 0])->assertStatus(422);

        $this->assertSame(1, (int) $balance->fresh()->quantity);
        $this->assertDatabaseHas('customer_return_visit_items', [
            'id' => $promiseItemId,
            'promise_resolution' => 'fulfilled',
            'fulfilled_by_visit_item_id' => $receiptItemId,
        ]);
        $this->assertDatabaseHas('customer_return_request_items', ['id' => $requestItemId, 'status' => 'received']);
        $this->assertDatabaseHas('customer_return_requests', ['id' => $requestId, 'status' => 'closed']);
        $this->assertSame(1, DB::table('customer_return_unit_acceptances')->where('product_cart_id', $line->id)->where('unit_ordinal', 1)->count());
        $this->assertSame(0, TreasuryMovement::query()->where('source_type', 'customer_return')->count());
    }

    private function deliveredOrder(int $customerId, ?string $orderNumber, int $productId, string $productName, int $quantity, float $total): Cart
    {
        $order = Cart::query()->create([
            'customer_id' => $customerId,
            'status' => 'completed',
            'order_number' => $orderNumber,
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'shipped_at' => now(),
            'total_price_before_coupon' => $total,
            'total_price_after_coupon' => $total,
        ]);
        $order->productCarts()->create([
            'product_id' => $productId,
            'count' => $quantity,
            'sum_price' => $total,
            'product_snapshot' => [
                'product_id' => $productId,
                'name' => $productName,
                'image' => 'return-item.jpg',
                'price' => $total / $quantity,
            ],
        ]);

        return $order;
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Returns Manager',
            'email' => 'return-request-online-manager@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}
