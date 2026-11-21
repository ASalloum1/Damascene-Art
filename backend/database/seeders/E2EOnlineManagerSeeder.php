<?php

namespace Database\Seeders;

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
    }
}
