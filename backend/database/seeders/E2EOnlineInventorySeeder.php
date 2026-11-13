<?php

namespace Database\Seeders;

use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OnlineWarehouseAllowance;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\StoreStockBalance;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Creates fixture-only stock and an online manager for isolated E2E stacks.
 * This seeder is invoked by the dashboard E2E stack scripts, never by DatabaseSeeder.
 */
class E2EOnlineInventorySeeder extends Seeder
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

        $product = Product::query()->where('name', 'Mosaic Mirror')->firstOrFail();
        $sourceStores = collect([
            Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail(),
            Store::query()->where('name', 'Damascene Art Coast')->firstOrFail(),
            Store::query()->where('system_key', 'central-warehouse')->firstOrFail(),
        ]);

        foreach ($sourceStores as $store) {
            OnlineSourcePreference::query()->updateOrCreate(
                ['store_id' => $store->id],
                ['enabled' => true],
            );
            OnlineProductSourcePreference::query()->updateOrCreate(
                ['product_id' => $product->id, 'store_id' => $store->id],
                ['visible' => true],
            );
        }

        foreach ([
            [$sourceStores[0], 3],
            [$sourceStores[1], 3],
            [$sourceStores[2], 7],
            [Store::query()->where('system_key', 'online-store')->firstOrFail(), 0],
        ] as [$store, $quantity]) {
            StoreStockBalance::query()->updateOrCreate(
                ['product_id' => $product->id, 'store_id' => $store->id],
                ['quantity' => $quantity],
            );
        }

        OnlineWarehouseAllowance::query()->updateOrCreate(
            ['product_id' => $product->id],
            ['granted_quantity' => 2, 'consumed_quantity' => 0],
        );
    }
}
