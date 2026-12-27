<?php

namespace Tests\Feature\storeManagers;

use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\backoffice\PointOfSaleService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class PointOfSaleTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_sale_defaults_to_catalog_prices_and_total_when_no_negotiation_is_entered(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'Mosaic Mirror', oldPrice: 150, newPrice: 120, amount: 8);
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $store->id,
            'quantity' => 1,
        ]);

        $sale = $this->confirmSale($manager, $store, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [[
                'product_id' => $product->id,
                'quantity' => 1,
            ]],
        ]);

        $this->assertEquals(120, $sale['subtotal']);
        $this->assertEquals(120, $sale['total']);
        $this->assertEquals(120, $sale['items'][0]['catalog_unit_price']);
        $this->assertEquals(120, $sale['items'][0]['unit_price']);

        $this->assertDatabaseHas('treasury_movements', [
            'store_id' => $store->id,
            'movement_type' => 'pos_sale',
            'signed_amount' => 120,
        ]);
    }

    public function test_pos_search_and_sale_exclude_stock_reserved_for_an_outgoing_transfer(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore('reserved-pos@example.com', 'Reserved POS Branch');
        $product = $this->createLegacyProduct($store, 'Reserved POS Bowl', amount: 0);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $store->id,
            'quantity' => 5,
            'reserved_quantity' => 2,
        ]);

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/pos/products?search=Reserved')
            ->assertOk()
            ->assertJsonPath('data.products.0.available_quantity', 3);

        $this->confirmSale($manager, $store, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $product->id, 'quantity' => 3]],
        ]);

        $this->assertSame(2, (int) $balance->fresh()->quantity);
        $this->assertSame(2, (int) $balance->fresh()->reserved_quantity);
        $this->assertSame(0, $balance->fresh()->availableQuantity());
        $this->assertDatabaseCount('in_store_sales', 1);

        $this->assertSaleRefused(409, $manager, $store, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ]);

        $this->assertSame(2, (int) $balance->fresh()->quantity);
        $this->assertSame(2, (int) $balance->fresh()->reserved_quantity);
        $this->assertDatabaseCount('in_store_sales', 1);
        $this->assertDatabaseCount('treasury_movements', 1);
    }

    public function test_pos_search_resolves_the_shared_qr_code_for_a_sellable_product(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'QR Tagged Bowl');
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $store->id,
            'quantity' => 2,
        ]);
        $code = 'QR-DA-'.str_pad((string) $product->id, 3, '0', STR_PAD_LEFT);

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/pos/products?search='.$code)
            ->assertOk()
            ->assertJsonCount(1, 'data.products')
            ->assertJsonPath('data.products.0.id', $product->id)
            ->assertJsonPath('data.products.0.qr_code', $code)
            ->assertJsonPath('data.products.0.available_quantity', 2);
    }

    public function test_pos_search_does_not_resolve_a_disabled_product_qr_code(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'QR Disabled Bowl');
        $product->forceFill(['qr_enabled' => false])->save();
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $store->id,
            'quantity' => 2,
        ]);

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/pos/products?search='.Product::qrCodeForId($product->id))
            ->assertOk()
            ->assertJsonCount(0, 'data.products');
    }

    public function test_store_manager_can_confirm_a_negotiated_cash_sale_once(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'Mosaic Mirror', oldPrice: 150, newPrice: 120, amount: 8);
        $balance = StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $store->id,
            'quantity' => 3,
        ]);
        $confirmationKey = (string) Str::uuid();

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/pos/products?search=Mosaic')
            ->assertOk()
            ->assertJsonPath('data.products.0.id', $product->id)
            ->assertJsonPath('data.products.0.name', 'Mosaic Mirror')
            ->assertJsonPath('data.products.0.price', 120)
            ->assertJsonPath('data.products.0.available_quantity', 3);
        $this->assertSame(3, (int) $balance->fresh()->quantity);
        $this->assertDatabaseCount('in_store_sales', 0);
        $this->assertDatabaseCount('treasury_movements', 0);

        $payload = [
            'confirmation_key' => $confirmationKey,
            'items' => [[
                'product_id' => $product->id,
                'quantity' => 2,
                'unit_price' => 80,
            ]],
            'final_total' => 150,
        ];

        $sale = $this->confirmSale($manager, $store, $payload);
        $this->assertEquals(160, $sale['subtotal']);
        $this->assertEquals(150, $sale['total']);
        $this->assertEquals(80, $sale['items'][0]['unit_price']);
        $this->assertEquals(160, $sale['items'][0]['line_total']);

        $saleId = $sale['id'];

        $this->assertDatabaseHas('in_store_sales', [
            'id' => $saleId,
            'store_id' => $store->id,
            'confirmation_key' => $confirmationKey,
            'subtotal' => 160,
            'total' => 150,
        ]);
        $this->assertDatabaseHas('in_store_sale_items', [
            'in_store_sale_id' => $saleId,
            'product_id' => $product->id,
            'quantity' => 2,
            'unit_price' => 80,
            'line_total' => 160,
        ]);
        $this->assertDatabaseHas('treasury_movements', [
            'store_id' => $store->id,
            'movement_type' => 'pos_sale',
            'source_type' => 'in_store_sale',
            'source_id' => $saleId,
            'signed_amount' => 150,
        ]);

        $this->getJson('/api/store-manager/pos/products?search=Mosaic')
            ->assertOk()
            ->assertJsonPath('data.products.0.available_quantity', 1);
        $this->getJson('/api/store-manager/products')
            ->assertOk()
            ->assertJsonPath('data.products.0.price', 120);

        $this->assertSame($saleId, $this->confirmSale($manager, $store, $payload)['id']);

        $this->assertSame(1, (int) $balance->fresh()->quantity);
        $this->assertSame(120.0, (float) $product->fresh()->new_price);
        $this->assertDatabaseCount('in_store_sales', 1);
        $this->assertDatabaseCount('in_store_sale_items', 1);
        $this->assertDatabaseCount('treasury_movements', 1);
    }

    public function test_the_receipt_of_a_sale_gets_the_branchs_address_and_phone_at_the_till_and_from_the_daily_log(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $store->update(['name' => 'فرع الحميدية', 'address' => 'سوق الحميدية', 'address_en' => 'Al Hamidiyah Souq', 'phone' => '+963 937 257 257']);
        $product = $this->createLegacyProduct($store, 'Mosaic Mirror', oldPrice: 150, newPrice: 120, amount: 8);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'quantity' => 3]);
        $this->signInPortal($manager);

        $sale = $this->confirmSale($manager, $store, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ]);

        $head = [
            'id' => $store->id, 'name' => 'فرع الحميدية', 'address' => 'سوق الحميدية',
            'english_address' => 'Al Hamidiyah Souq', 'phone' => '+963 937 257 257',
        ];
        $this->assertSame($head, $sale['store']);
        $this->getJson('/api/store-manager/daily-log')->assertOk()->assertJsonPath('data.store', [...$head, 'system_key' => null]);
        $stores = $this->signInPortal($this->createAdmin())->getJson('/api/admin/daily-log')->assertOk()->json('data.stores');
        $this->assertSame([...$head, 'system_key' => null], collect($stores)->firstWhere('id', $store->id));
        $warehouse = collect($stores)->firstWhere('system_key', 'central-warehouse');
        $this->assertSame([null, '', null], [$warehouse['address'], $warehouse['english_address'], $warehouse['phone']]);
    }

    public function test_insufficient_stock_leaves_every_sale_line_and_treasury_unchanged(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $firstProduct = $this->createLegacyProduct($store, 'Mosaic Mirror');
        $secondProduct = $this->createLegacyProduct($store, 'Copper Tray');
        $firstBalance = StoreStockBalance::query()->create([
            'product_id' => $firstProduct->id,
            'store_id' => $store->id,
            'quantity' => 3,
        ]);
        $secondBalance = StoreStockBalance::query()->create([
            'product_id' => $secondProduct->id,
            'store_id' => $store->id,
            'quantity' => 1,
        ]);

        $this->assertSaleRefused(409, $manager, $store, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [
                ['product_id' => $firstProduct->id, 'quantity' => 1],
                ['product_id' => $secondProduct->id, 'quantity' => 2],
            ],
            'final_total' => 200,
        ]);

        $this->assertSame(3, (int) $firstBalance->fresh()->quantity);
        $this->assertSame(1, (int) $secondBalance->fresh()->quantity);
        $this->assertDatabaseCount('in_store_sales', 0);
        $this->assertDatabaseCount('in_store_sale_items', 0);
        $this->assertDatabaseCount('treasury_movements', 0);
    }

    public function test_store_manager_cannot_search_or_sell_a_product_from_another_store(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore('manager@example.com', 'Main Store');
        [, , $otherStore] = $this->createStoreManagerWithStore('other@example.com', 'Other Store');
        $ownProduct = $this->createLegacyProduct($store, 'Mosaic Mirror');
        $otherProduct = $this->createLegacyProduct($otherStore, 'Mosaic Mirror Elsewhere');
        $ownBalance = StoreStockBalance::query()->create([
            'product_id' => $ownProduct->id,
            'store_id' => $store->id,
            'quantity' => 2,
        ]);
        $otherBalance = StoreStockBalance::query()->create([
            'product_id' => $otherProduct->id,
            'store_id' => $otherStore->id,
            'quantity' => 2,
        ]);

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/pos/products?search=Mosaic')
            ->assertOk()
            ->assertJsonPath('data.products.0.id', $ownProduct->id)
            ->assertJsonMissing(['id' => $otherProduct->id]);

        $this->assertSaleRefused(404, $manager, $store, [
            'confirmation_key' => (string) Str::uuid(),
            'items' => [['product_id' => $otherProduct->id, 'quantity' => 1]],
        ]);

        $this->assertSame(2, (int) $ownBalance->fresh()->quantity);
        $this->assertSame(2, (int) $otherBalance->fresh()->quantity);
        $this->assertDatabaseCount('in_store_sales', 0);
        $this->assertDatabaseCount('treasury_movements', 0);
    }

    public function test_confirmation_key_cannot_be_reused_for_a_different_sale(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createLegacyProduct($store, 'Mosaic Mirror');
        StoreStockBalance::query()->create([
            'product_id' => $product->id,
            'store_id' => $store->id,
            'quantity' => 2,
        ]);
        $confirmationKey = (string) Str::uuid();

        $payload = [
            'confirmation_key' => $confirmationKey,
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
            'final_total' => 120,
        ];

        $this->confirmSale($manager, $store, $payload);
        $this->assertSaleRefused(409, $manager, $store, array_merge($payload, ['final_total' => 100]));

        $this->assertDatabaseCount('in_store_sales', 1);
        $this->assertDatabaseCount('in_store_sale_items', 1);
        $this->assertDatabaseCount('treasury_movements', 1);
        $this->assertDatabaseHas('store_stock_balances', [
            'store_id' => $store->id,
            'product_id' => $product->id,
            'quantity' => 1,
        ]);
    }

    public function test_initial_catalog_is_bounded_to_available_stock_at_the_managers_store(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        [, , $otherStore] = $this->createStoreManagerWithStore('other-pos@example.com', 'Other POS');
        $foreign = $this->createLegacyProduct($otherStore, '000 Foreign POS');
        StoreStockBalance::query()->create(['product_id' => $foreign->id, 'store_id' => $otherStore->id, 'quantity' => 5]);
        $reserved = $this->createLegacyProduct($store, '001 Fully Reserved');
        StoreStockBalance::query()->create(['product_id' => $reserved->id, 'store_id' => $store->id, 'quantity' => 2, 'reserved_quantity' => 2]);
        for ($index = 0; $index < 51; $index++) {
            $product = $this->createLegacyProduct($store, sprintf('Available %02d', $index));
            StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $store->id, 'quantity' => 3, 'reserved_quantity' => 1]);
        }

        $this->signInPortal($manager);
        $this->getJson('/api/store-manager/pos/products')
            ->assertOk()
            ->assertJsonCount(50, 'data.products')
            ->assertJsonPath('data.products.0.image', 'mosaic-mirror.jpg')
            ->assertJsonPath('data.products.0.available_quantity', 2)
            ->assertJsonMissing(['id' => $foreign->id])
            ->assertJsonMissing(['id' => $reserved->id])
            ->assertJsonPath('data.total', 51);
        $this->getJson('/api/store-manager/pos/products?page=2')->assertOk()
            ->assertJsonPath('data.products.*.name', ['Available 50'])->assertJsonPath('data.total', 51);
        $this->getJson('/api/store-manager/pos/products?search=Available&page=2')->assertOk()->assertJsonCount(1, 'data.products');
    }

    public function test_a_name_is_found_however_its_letters_are_typed(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $tray = $this->createLegacyProduct($store, 'صينيّة مثمّنة بالصدف');
        StoreStockBalance::query()->create(['product_id' => $tray->id, 'store_id' => $store->id, 'quantity' => 1]);
        $this->signInPortal($manager);

        foreach (['صينيه', 'مثمنة', 'صينية مثمنه', 'صينيّة'] as $typed) {
            $this->getJson('/api/store-manager/pos/products?search='.urlencode($typed))->assertOk()->assertJsonPath('data.products.*.id', [$tray->id]);
        }
        $this->getJson('/api/store-manager/pos/products?search='.urlencode('صندوق'))->assertOk()->assertJsonPath('data', ['products' => [], 'total' => 0]);
    }

    public function test_blank_product_search_is_rejected(): void
    {
        [$manager, , $store] = $this->createStoreManagerWithStore();
        $this->createLegacyProduct($store, 'Mosaic Mirror');
        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/pos/products?search=%20%20')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('search');
    }

    /**
     * The sale service behind the POS draft's `pos/draft/sale` endpoint (the legacy
     * `POST pos/sales` route had no caller and was removed in #243).
     *
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function confirmSale(User $manager, Store $store, array $payload): array
    {
        return app(PointOfSaleService::class)->confirmSale($store, $manager, $payload);
    }

    /** @param  array<string, mixed>  $payload */
    private function assertSaleRefused(int $status, User $manager, Store $store, array $payload): void
    {
        try {
            $this->confirmSale($manager, $store, $payload);
        } catch (HttpException $exception) {
            $this->assertSame($status, $exception->getStatusCode());

            return;
        }

        $this->fail("The sale was not refused with HTTP {$status}.");
    }
}
