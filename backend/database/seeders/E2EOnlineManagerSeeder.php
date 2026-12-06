<?php

namespace Database\Seeders;

use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Creates the online-manager login fixture for the store-manager dashboard E2E stack.
 */
class E2EOnlineManagerSeeder extends Seeder
{
    public function run(): void
    {
        $user = User::query()->updateOrCreate(
            ['email' => 'online.manager@example.com'],
            [
                'first_name' => 'Online',
                'last_name' => 'Manager',
                'password' => 'password123',
                'type' => 'online-manager',
                'status' => 'active',
            ],
        );
        $manager = StoreManager::query()->updateOrCreate(
            ['user_id' => $user->id],
            ['status' => 'active'],
        );

        Store::query()
            ->where('system_key', 'online-store')
            ->update(['store_manager_id' => $manager->id]);

        $branchRequester = User::query()->where('email', 'manager1@example.com')->firstOrFail();
        $branch = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $product = Product::query()->where('name', 'Mosaic Mirror')->firstOrFail();

        foreach ([[$branchRequester, $branch], [$user, $onlineStore]] as [$requester, $store]) {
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
        }

        ProductRequest::query()->create([
            'type' => 'addition',
            'status' => 'pending',
            'requester_id' => $branchRequester->id,
            'requester_name' => trim($branchRequester->first_name.' '.$branchRequester->last_name),
            'store_id' => $branch->id,
            'quantity' => 2,
            'proposal' => [
                'name' => 'E2E Pending Online Brass Tray',
                'details' => 'A seeded addition request for the online review queue.',
                'price' => 210,
            ],
        ]);
    }
}
