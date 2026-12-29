<?php

namespace Tests\Feature\storeManagers;

use App\Models\StoreStockBalance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DisabledBranchTest extends TestCase
{
    use CreatesPortalFixtures, RefreshDatabase;

    private const BASE = '/api/store-manager/';

    private const REFUSAL = ['code' => 'branch_disabled'];

    public function test_the_assigned_manager_can_read_the_dashboard_and_count_the_till(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $store->update(['status' => 'disabled']);
        $this->signInPortal($manager);
        $this->getJson(self::BASE.'dashboard')->assertOk();
        $this->getJson(self::BASE.'reports/financial')->assertOk();
        $this->postJson(self::BASE.'treasury/counts', ['actual_amount' => 0, 'expected_balance' => 0])->assertCreated();
    }

    public function test_existing_transfers_can_finish_but_neither_end_can_start_another(): void
    {
        [$sender, , $source] = $this->createStoreManagerWithStore();
        [$receiver, , $destination] = $this->createStoreManagerWithStore('receiving@example.com', 'Receiving');
        $product = $this->createLegacyProduct($source);
        StoreStockBalance::create(['store_id' => $source->id, 'product_id' => $product->id, 'quantity' => 5]);
        $move = ['to_store_id' => $destination->id, 'product_id' => $product->id, 'quantity' => 1];
        $base = self::BASE.'transfers';
        $this->signInPortal($sender);
        $id = $this->postJson($base, $move)->assertCreated()->json('data.transfer.id');
        $destination->update(['status' => 'disabled']);
        $this->postJson($base, $move)->assertUnprocessable();
        $source->update(['status' => 'disabled']);
        $this->getJson($base)->assertOk()->assertJsonPath('data.transfers.0.id', $id);
        $this->postJson($base, $move)->assertForbidden();
        $this->postJson("$base/$id/ship", ['idempotency_key' => 'ship-disabled'])->assertOk();
        $this->signInPortal($receiver)->postJson("$base/$id/receipt", [
            'idempotency_key' => 'receive-disabled', 'quantity' => 1,
        ])->assertOk()->assertJsonPath('data.transfer.received_quantity', 1);
        $this->assertDatabaseHas('store_stock_balances', ['store_id' => $destination->id, 'product_id' => $product->id, 'quantity' => 1]);
        $destination->update(['status' => 'active']);
        $this->signInPortal($this->createAdmin())->postJson('/api/admin/transfers', $move + ['from_store_id' => $source->id])
            ->assertUnprocessable()->assertJsonValidationErrors('from_store_id');
    }

    public function test_a_disabled_branch_keeps_its_account_and_vendor_book_but_cannot_post_an_expense(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $store->update(['status' => 'disabled']);
        $this->signInPortal($manager);
        $expense = ['request_key' => (string) Str::uuid(), 'description' => 'Boxes', 'category' => 'supplies', 'amount' => 25];
        $this->postJson(self::BASE.'expenses', $expense)->assertConflict()->assertJson(self::REFUSAL);
        $this->assertDatabaseCount('store_expenses', 0);
        $this->getJson(self::BASE.'profile')->assertOk()->assertJsonPath('data.profile.branch_disabled', true);
        $this->getJson(self::BASE.'expenses-vendors')->assertOk();
        $this->postJson(self::BASE.'vendor-invoices', [
            'request_key' => (string) Str::uuid(), 'vendor_name' => 'Wood', 'total_amount' => 50,
        ])->assertCreated();
        $store->update(['status' => 'active']);
        $this->getJson(self::BASE.'profile')->assertOk()->assertJsonPath('data.profile.branch_disabled', false);
        $this->postJson(self::BASE.'expenses', $expense)->assertCreated();
    }

    public static function proposals(): iterable
    {
        yield 'new card' => [['type' => 'addition', 'name' => 'Box', 'price' => 20, 'details' => 'Oak', 'quantity' => 2]];
        yield 'more stock' => [['type' => 'addition', 'quantity' => 2]];
        yield 'change a card' => [['type' => 'modification', 'details' => 'Updated']];
        yield 'restock' => [['type' => 'restock']];
    }

    #[DataProvider('proposals')]
    public function test_no_new_product_proposal(array $proposal): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store);
        $this->signInPortal($manager);
        if ($proposal['type'] === 'restock') {
            $proposal['items'] = [['product_id' => $product->id]];
        } elseif (! isset($proposal['name'])) {
            $proposal['product_id'] = $product->id;
        }
        $store->update(['status' => 'disabled']);
        $this->postJson(self::BASE.'product-requests', $proposal)->assertConflict()->assertJson(self::REFUSAL);
        $this->assertDatabaseCount('product_requests', 0);
        $this->assertDatabaseCount('restock_requests', 0);
        $this->getJson(self::BASE.'product-requests')->assertOk();
    }

    public function test_disabling_between_review_and_confirmation_preserves_the_invoice_without_selling(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store);
        $balance = StoreStockBalance::create(['store_id' => $store->id, 'product_id' => $product->id, 'quantity' => 3]);
        $this->signInPortal($manager);
        $base = self::BASE.'pos/draft/';
        $tab = ['tab_id' => (string) Str::uuid()];
        $line = $tab + ['revision' => 0, 'product_id' => $product->id, 'quantity' => 2];
        $draft = $tab + ['revision' => 1];
        $sale = $draft + ['confirmation_key' => (string) Str::uuid(), 'prices' => []];
        $this->postJson($base.'lease', $tab)->assertOk();
        $this->putJson($base.'line', $line)->assertOk();
        $this->postJson($base.'review', $draft)->assertOk();
        $store->update(['status' => 'disabled']);
        $this->postJson($base.'sale', $sale)->assertConflict()->assertJson(self::REFUSAL);
        $this->assertDatabaseCount('in_store_sales', 0);
        $this->assertSame(3, (int) $balance->fresh()->quantity);
        $this->postJson($base.'edit', $draft)->assertConflict()->assertJson(self::REFUSAL);
        $this->deleteJson($base.'lease', $tab)->assertNoContent();
        $store->update(['status' => 'active']);
        $this->postJson($base.'lease', $tab)->assertOk()->assertJsonPath('lines.0.quantity', 2);
        $this->postJson($base.'sale', $sale)->assertCreated();
        $this->assertSame(1, (int) $balance->fresh()->quantity);
    }

    public function test_neither_a_tab_nor_a_paired_phone_can_change_the_draft(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store);
        $this->signInPortal($manager);
        $base = self::BASE.'pos/draft/';
        $tab = ['tab_id' => (string) Str::uuid(), 'realtime_ready' => true];
        $draft = $tab + ['revision' => 0];
        $this->postJson($base.'lease', $tab)->assertOk();
        $store->update(['status' => 'disabled']);
        $this->postJson($base.'lease', $tab)->assertConflict()->assertJson(self::REFUSAL);
        $this->putJson($base.'line', $draft + ['product_id' => $product->id, 'quantity' => 1])->assertConflict()->assertJson(self::REFUSAL);
        $this->putJson($base.'coupon', $draft + ['coupon_code' => null])->assertConflict()->assertJson(self::REFUSAL);
        $this->postJson($base.'review', $draft)->assertConflict()->assertJson(self::REFUSAL);
        $this->postJson($base.'scans/1/ack', $tab)->assertConflict()->assertJson(self::REFUSAL);
        $code = $this->postJson(self::BASE.'pos/pairing-codes')->assertCreated()->json('code');
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('X-XSRF-TOKEN');
        auth()->forgetGuards();
        $token = $this->postJson('/api/pos/phone-pairings', ['code' => $code, 'label' => 'Phone'])->assertCreated()->json('token');
        $this->withToken($token)->getJson('/api/pos/phone')->assertOk()->assertJsonPath('ready', false)->assertJsonPath('branch_disabled', true);
        $this->withToken($token)->postJson('/api/pos/phone/scans', [
            'request_id' => (string) Str::uuid(), 'code' => 'QR-DA-001',
        ])->assertConflict()->assertJson(self::REFUSAL);
        $this->withToken($token)->putJson('/api/pos/phone/coupon', [
            'generation' => 1, 'revision' => 0, 'coupon_code' => null,
        ])->assertConflict()->assertJson(self::REFUSAL);
        $this->assertDatabaseCount('pos_phone_scans', 0);
        $this->withToken($token)->deleteJson('/api/pos/phone')->assertNoContent();
    }
}
