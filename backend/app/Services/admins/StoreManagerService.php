<?php

namespace App\Services\admins;

use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class StoreManagerService
{
    public function create(array $data): StoreManager
    {
        return DB::transaction(function () use ($data): StoreManager {
            $user = User::create([
                'first_name' => $data['first_name'],
                'last_name' => $data['last_name'],
                'phone' => $data['phone'],
                'email' => $data['email'],
                'password' => $data['password'],
                'address' => $data['address'],
                'type' => 'store-manager',
                'status' => $data['status'],
            ]);

            $storeManager = StoreManager::create([
                'user_id' => $user->id,
                'status' => $data['status'],
            ]);

            return $storeManager->load('user');
        });
    }
}
