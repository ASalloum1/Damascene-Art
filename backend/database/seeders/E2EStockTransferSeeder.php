<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use Illuminate\Database\Seeder;

/**
 * Creates isolated stock for the store-manager stock-transfer E2E flow.
 * Never invoked by DatabaseSeeder.
 */
class E2EStockTransferSeeder extends Seeder
{
    public function run(): void
    {
        $branch = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        // A catalog-wide category; the balance rows below place the product (ADR 0043).
        $category = Category::query()->firstOrCreate(['name' => 'Stock Transfer E2E']);
        $product = Product::query()->updateOrCreate([
            'category_id' => $category->id,
            'name' => 'Stock Transfer Test Tray',
        ], [
            'old_price' => 85,
            'new_price' => 65,
            'amount' => 0,
            'image' => '/storage/copper-tray.jpg',
            'status' => 'active',
            'average_rate' => 4.7,
        ]);

        foreach ([[$branch, 3], [$onlineStore, 0]] as [$store, $quantity]) {
            StoreStockBalance::query()->updateOrCreate(
                ['product_id' => $product->id, 'store_id' => $store->id],
                ['quantity' => $quantity],
            );
        }
    }
}
