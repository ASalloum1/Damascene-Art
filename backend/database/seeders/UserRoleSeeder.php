<?php

namespace Database\Seeders;

use App\Models\Admin;
use App\Models\Customer;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Database\Seeder;

class UserRoleSeeder extends Seeder
{
    public function run(): void
    {
        $adminUser = User::updateOrCreate(
            ['email' => 'admin@example.com'],
            [
                'first_name' => 'Admin',
                'last_name' => 'User',
                'phone' => '0999000001',
                'password' => 'password123',
                'address' => 'Damascus, Syria',
                'type' => 'admin',
            ]
        );

        Admin::updateOrCreate(
            ['user_id' => $adminUser->id],
            []
        );

        $storeManagers = [
            [
                'email' => 'manager1@example.com',
                'first_name' => 'Store',
                'last_name' => 'Manager One',
                'phone' => '0999000002',
                'address' => 'Aleppo, Syria',
                'status' => 'active',
            ],
            [
                'email' => 'manager2@example.com',
                'first_name' => 'Store',
                'last_name' => 'Manager Two',
                'phone' => '0999000003',
                'address' => 'Homs, Syria',
                'status' => 'active',
            ],
        ];

        foreach ($storeManagers as $managerData) {
            $user = User::updateOrCreate(
                ['email' => $managerData['email']],
                [
                    'first_name' => $managerData['first_name'],
                    'last_name' => $managerData['last_name'],
                    'phone' => $managerData['phone'],
                    'password' => 'password123',
                    'address' => $managerData['address'],
                    'type' => 'store-manager',
                ]
            );

            StoreManager::updateOrCreate(
                ['user_id' => $user->id],
                ['status' => $managerData['status']]
            );
        }

        $customers = [
            [
                'email' => 'customer1@example.com',
                'first_name' => 'Rama',
                'last_name' => 'Ali',
                'phone' => '0999000004',
                'address' => 'Damascus, Syria',
            ],
            [
                'email' => 'customer2@example.com',
                'first_name' => 'Omar',
                'last_name' => 'Khaled',
                'phone' => '0999000005',
                'address' => 'Latakia, Syria',
            ],
            [
                'email' => 'customer3@example.com',
                'first_name' => 'Lina',
                'last_name' => 'Saad',
                'phone' => '0999000006',
                'address' => 'Tartus, Syria',
            ],
        ];

        foreach ($customers as $customerData) {
            $user = User::updateOrCreate(
                ['email' => $customerData['email']],
                [
                    'first_name' => $customerData['first_name'],
                    'last_name' => $customerData['last_name'],
                    'phone' => $customerData['phone'],
                    'password' => 'password123',
                    'address' => $customerData['address'],
                    'type' => 'customers',
                ]
            );

            Customer::updateOrCreate(
                ['user_id' => $user->id],
                []
            );
        }
    }
}
