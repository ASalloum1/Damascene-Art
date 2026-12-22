<?php

namespace Database\Seeders;

use App\Models\Product;
use App\Models\Store;
use Illuminate\Database\Seeder;

class E2ECustomerShopAvailabilitySeeder extends Seeder
{
    public function run(): void
    {
        $this->call(E2EProductOrderLimitSeeder::class);

        // A visible product newer than the shop's ten eligible products. Its
        // zero balance overrides the positive legacy amount (ADR 0006).
        $product = Product::query()->updateOrCreate(['name' => 'E2E Sold Out Teapot'], [
            'details' => 'An engraved brass teapot with a wooden handle.',
            'old_price' => 60,
            'new_price' => 45,
            'amount' => 5,
            'status' => 'active',
            'online_hidden' => false,
        ]);
        $product->stockBalances()->updateOrCreate(
            ['store_id' => Store::query()->where('system_key', 'online-store')->firstOrFail()->id],
            ['quantity' => 0, 'reserved_quantity' => 0],
        );
    }
}
