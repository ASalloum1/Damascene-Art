<?php

namespace Database\Seeders;

use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\RestockRequest;
use App\Models\Store;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Creates a pending intake only for the isolated Admin-panel E2E stack.
 * This is not part of the application's normal database seeders.
 */
class E2EProductRequestSeeder extends Seeder
{
    public function run(): void
    {
        $requester = User::query()->where('email', 'manager1@example.com')->firstOrFail();
        $store = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();

        ProductRequest::query()->create([
            'type' => 'addition',
            'status' => 'pending',
            'requester_id' => $requester->id,
            'requester_name' => trim($requester->first_name.' '.$requester->last_name),
            'store_id' => $store->id,
            'quantity' => 3,
            'proposal' => [
                'name' => 'E2E Pending Brass Tray',
                'details' => 'Hand-cut brass detail for reviewer-flow coverage.',
                'price' => 275,
            ],
        ]);

        $product = Product::query()->where('name', 'Mosaic Mirror')->firstOrFail();
        // The demo catalog names a file that does not exist; request photos need one that loads.
        $product->update(['image' => 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="%23c8a45a"/><circle cx="160" cy="120" r="78" fill="%231b2444"/></svg>']);
        ProductRequest::query()->create([
            'type' => 'modification',
            'status' => 'pending',
            'requester_id' => $requester->id,
            'requester_name' => trim($requester->first_name.' '.$requester->last_name),
            'store_id' => $store->id,
            'product_id' => $product->id,
            'proposal' => [
                'name' => $product->name,
                'details' => $product->details,
                'price' => $product->price,
            ],
        ]);

        $restock = RestockRequest::query()->create([
            'requester_id' => $requester->id,
            'requester_name' => trim($requester->first_name.' '.$requester->last_name),
            'store_id' => $store->id,
        ]);

        ProductRequest::query()->create([
            'type' => 'restock',
            'restock_request_id' => $restock->id,
            'status' => 'pending',
            'requester_id' => $requester->id,
            'requester_name' => trim($requester->first_name.' '.$requester->last_name),
            'store_id' => $store->id,
            'product_id' => $product->id,
            'quantity' => null,
        ]);
    }
}
