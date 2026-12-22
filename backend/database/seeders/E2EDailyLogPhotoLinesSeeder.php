<?php

namespace Database\Seeders;

use App\Models\InStoreSale;
use App\Models\Product;
use App\Models\Store;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * One Downtown invoice on its own business day (2024-06-04), for the daily-log photo column:
 * a long Latin and a short Arabic line name with gallery photos (E2EProductGallerySeeder) and
 * one line without. The Copper Tray line keeps the Arabic name it was sold under, before the
 * catalog rename. No other stack figure reads that day. Runs after E2EProductGallerySeeder.
 */
class E2EDailyLogPhotoLinesSeeder extends Seeder
{
    public function run(): void
    {
        $branch = Store::where('name', 'Damascene Art Downtown')->firstOrFail();
        $lines = [
            [E2EProductGallerySeeder::PRODUCT_NAME, E2EProductGallerySeeder::PRODUCT_NAME, 1, 125],
            ['Damascus Lantern', 'Damascus Lantern', 1, 79],
            ['Copper Tray', 'صينية نحاس', 2, 65],
        ];
        $invoice = InStoreSale::create([
            'store_id' => $branch->id, 'confirmed_by_user_id' => $branch->manager->user_id,
            'confirmation_key' => (string) Str::uuid(), 'request_fingerprint' => str_repeat('b', 64),
            'subtotal' => '334.00', 'total' => '334.00', 'confirmed_at' => '2024-06-04 09:00:00',
        ]);
        foreach ($lines as [$product, $soldAs, $quantity, $price]) {
            $invoice->items()->create([
                'product_id' => Product::where('name', $product)->firstOrFail()->id, 'product_name' => $soldAs, 'quantity' => $quantity,
                'catalog_unit_price' => $price, 'unit_price' => $price, 'line_total' => $price * $quantity,
            ]);
        }
    }
}
