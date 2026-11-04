<?php

namespace App\Services\Auth;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class CustomerRegisterService
{
    public function register(array $data): Customer
    {
        return DB::transaction(function () use ($data): Customer {
            $user = User::create([
                'first_name' => $data['first_name'],
                'last_name' => $data['last_name'],
                'phone' => $data['phone'] ?? null,
                'email' => $data['email'],
                'password' => $data['password'],
                'address' => $data['address'],
                'type' => 'customers',
            ]);

            $customer = Customer::create([
                'user_id' => $user->id,
            ]);

            return $customer->load('user');
        });
    }
}
