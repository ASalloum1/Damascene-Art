<?php

namespace Tests\Feature\categories;

use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\online\OnlineInventoryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * The demo shop places its products with branch stock (ADR 0043) and still
 * sells every one of them online in the seeded quantity.
 */
class SeededBranchStockTest extends TestCase
{
    use RefreshDatabase;

    public function test_seeded_products_sit_in_their_branch_stock_and_stay_buyable_online(): void
    {
        Storage::fake('public');
        $this->seed();

        // Customers never receive the stock count (D14): list what the shop shows, then read its online balance on the server.
        $listed = collect($this->getJson('/api/customers/products?per_page=50')->assertOk()->json('data.products'));
        $this->assertFalse($listed->contains(fn (array $product): bool => array_key_exists('amount', $product)));
        $shown = Product::query()->whereIn('id', $listed->pluck('id'))->get();
        $availability = app(OnlineInventoryService::class)->customerAvailability($shown);
        $available = $shown->mapWithKeys(fn (Product $product): array => [$product->name => $availability[$product->id]])->sortKeys()->all();
        $this->assertSame([
            'Ceramic Vase' => 22, 'Copper Tray' => 12, 'Damascus Lantern' => 9, 'Gift Basket' => 7,
            'Mosaic Mirror' => 10, 'Ramadan Candle Set' => 30, 'Wall Hanging' => 14, 'Wooden Box' => 18,
        ], $available);

        // Each demo category carries an Arabic name and its English name (#328).
        $this->assertSame([
            'إكسسوارات منزلية' => 'Home Accessories', 'ديكور يدوي' => 'Handmade Decor',
            'مجموعة موسمية' => 'Seasonal Collection', 'هدايا تقليدية' => 'Traditional Gifts',
        ], collect($this->getJson('/api/customers/categories')->assertOk()->json('data.categories'))->pluck('name_en', 'name')->sortKeys()->all());

        $downtown = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $manager = StoreManager::query()->with('user')->findOrFail($downtown->store_manager_id)->user;
        $this->signInPortal($manager);
        $this->assertSame(
            ['Copper Tray', 'Damascus Lantern', 'Mosaic Mirror', 'Wooden Box'],
            collect($this->getJson('/api/store-manager/pos/products')->assertOk()->json('data.products'))->pluck('name')->sort()->values()->all(),
        );
        $this->assertSame(0, (int) Product::query()->sum('amount'));

        // Demo orders reach the branch that holds their product through the saved line.
        $this->assertCount(2, $this->getJson('/api/store-manager/orders')->assertOk()->json('data.orders'));

        // Customers never learn which branch supplies their line (#322).
        $this->signInPortal(User::query()->where('email', 'customer2@example.com')->firstOrFail());
        $line = $this->getJson('/api/customers/orders')->assertOk()->json('data.orders.0.product_carts.0.product');
        $this->assertSame('Damascus Lantern', $line['name']);
        $this->assertArrayNotHasKey('store', $line);
        $this->assertArrayNotHasKey('store_id', $line);
    }
}
