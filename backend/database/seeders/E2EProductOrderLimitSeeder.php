<?php

namespace Database\Seeders;

use App\Models\Product;
use Illuminate\Database\Seeder;

/** Reuse catalog cards so shop filters, pagination and gallery order stay unchanged. */
class E2EProductOrderLimitSeeder extends Seeder
{
    public function run(): void
    {
        Product::where('name', 'Gift Basket')->sole()->stockBalances()->sole()->update(['quantity' => 1]);
        Product::where('name', 'Wall Hanging')->sole()->update([
            'max_quantity_per_order' => min(3, config('cart.max_quantity_per_order')),
        ]);
    }
}
