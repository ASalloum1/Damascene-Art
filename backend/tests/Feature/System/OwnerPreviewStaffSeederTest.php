<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\CustomerReturnRequest;
use App\Models\DamagedInventoryUnit;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\User;
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\returns\CustomerReturnRequestService;
use App\Services\returns\CustomerReturnService;
use App\Services\returns\DamagedInventoryService;
use App\Services\treasury\BranchSettlementService;
use App\Support\ProductImagePath;
use Database\Seeders\E2EBranchSettlementSeeder;
use Database\Seeders\E2EOnlineInventorySeeder;
use Database\Seeders\E2EOnlineManagerSeeder;
use Database\Seeders\E2EOrderFulfillmentSeeder;
use Database\Seeders\E2EProductGallerySeeder;
use Database\Seeders\E2EStockTransferSeeder;
use Database\Seeders\OwnerPreviewStaffSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** The owner-preview staff data seeds on top of the store-manager E2E stack's data and points only at rows and files that exist. */
class OwnerPreviewStaffSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_preview_rows_reference_existing_records_and_files_and_cover_every_state(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $this->seed();
        // The same seeders, in the same order, as frontend/store-manager-dashboard/scripts/e2e-stack.js.
        $this->seed([
            E2EOnlineInventorySeeder::class,
            E2EOnlineManagerSeeder::class,
            E2EBranchSettlementSeeder::class,
            E2EStockTransferSeeder::class,
            E2EOrderFulfillmentSeeder::class,
            E2EProductGallerySeeder::class,
        ]);
        $before = Cart::query()->max('id');

        $this->artisan('db:seed', ['--class' => OwnerPreviewStaffSeeder::class])
            ->expectsOutputToContain('Owner preview: delivered order ready for the in-store return receipt: ORD-')
            ->assertSuccessful();

        $this->assertSame([], DB::select('PRAGMA foreign_key_check'));
        $this->assertDatabaseCount('in_store_sales', 6);
        $this->assertDatabaseHas('in_store_sales', ['coupon_code' => 'PREVIEW20']);
        $this->assertDatabaseHas('in_store_sales', ['total' => '91.01']);
        $this->signInPortal(User::whereEmail('manager1@example.com')->firstOrFail())
            ->getJson('/api/store-manager/pos/return-sales')->assertOk()->assertJsonCount(4, 'data');

        $lines = ProductCart::query()->with('product')->whereHas('cart', fn ($query) => $query->where('id', '>', $before))->get();
        $this->assertNotEmpty($lines);
        foreach ($lines as $line) {
            $this->assertNotNull($line->product, "Order line {$line->id} points at a missing product.");
            $this->assertImageExists($line->product->image, "product {$line->product->name}");
            $this->assertImageExists($line->product_snapshot['image'] ?? null, "order line {$line->id} snapshot");
        }
        foreach (DamagedInventoryUnit::query()->get() as $unit) {
            $this->assertImageExists($unit->product_image, "damaged unit {$unit->id}");
        }

        $downtown = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $coast = Store::query()->where('name', 'Damascene Art Coast')->firstOrFail();
        $onlineManager = User::query()->where('email', 'online.manager@example.com')->firstOrFail();

        $branches = collect(app(BranchSettlementService::class)->onlineIndex($onlineManager)['branches'])->keyBy('id');
        // Downtown: paid 300 (E2E fixture) + 65 + 42 to customers; 100 settled, 60 of 80 received, 50 on its way.
        $this->assertEquals(
            ['accrued_amount' => 407.0, 'received_amount' => 160.0, 'in_transit_amount' => 50.0, 'shortage_amount' => 20.0, 'available_amount' => 177.0],
            collect($branches[$downtown->id])->only(['accrued_amount', 'received_amount', 'in_transit_amount', 'shortage_amount', 'available_amount'])->map(fn ($amount): float => (float) $amount)->all(),
        );
        $this->assertGreaterThan(0, (float) $branches[$coast->id]['received_amount']);
        $this->assertSame(30.0, (float) $branches[$coast->id]['in_transit_amount']);

        $followups = app(CustomerReturnRequestService::class)->managerIndex(null);
        $this->assertNotEmpty($followups['open_promises']);
        $this->assertEqualsCanonicalizing(
            ['requested', 'promised', 'received', 'rejected'],
            collect($followups['requests'])->pluck('items')->flatten(1)->pluck('status')->unique()->values()->all(),
        );
        // A closed request leaves the default list and is found by search.
        $closed = CustomerReturnRequest::query()->where('cart_id', '>', $before)->where('status', 'closed')->sole();
        $this->assertSame('closed', app(CustomerReturnRequestService::class)->managerIndex($closed->reference_code)['requests'][0]['status']);

        $this->assertEqualsCanonicalizing(
            ['reserved', 'in_transit', 'shortage', 'received'],
            collect(app(OnlineOrderFulfillmentService::class)->sourceTasks($downtown))->pluck('status')->unique()->values()->all(),
        );
        $this->assertNotEmpty(app(OnlineOrderFulfillmentService::class)->sourceTasks($coast));
        $this->assertCount(1, app(CustomerReturnService::class)->drafts($downtown)['drafts']);
        $this->assertGreaterThanOrEqual(2, collect(app(DamagedInventoryService::class)->index()['items'])->where('status', 'damaged')->count());

        // The printed order is delivered and untouched, so the branch desk can receive it back.
        $receiptOrder = Cart::query()->where('id', '>', $before)->orderBy('id')->firstOrFail();
        $lookup = app(CustomerReturnService::class)->lookupOrder($receiptOrder->order_number, $downtown);
        $this->assertNull($lookup['return_request']);
        $this->assertCount(2, $lookup['items']);
    }

    private function assertImageExists(?string $image, string $owner): void
    {
        $this->assertNotEmpty($image, "{$owner} has no image.");
        $path = ProductImagePath::resolveStoragePath($image);
        $this->assertTrue(Storage::disk('public')->exists($path), "{$owner} points at a missing file {$path}.");
    }
}
