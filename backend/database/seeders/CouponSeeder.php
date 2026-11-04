<?php

namespace Database\Seeders;

use App\Models\Admin;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\SpecialCoupon;
use Illuminate\Database\Seeder;

class CouponSeeder extends Seeder
{
    public function run(): void
    {
        $admin = Admin::query()
            ->whereHas('user', fn ($query) => $query->where('email', 'admin@example.com'))
            ->firstOrFail();

        $coupons = [
            ['name' => 'Welcome Discount', 'code' => 'WELCOME10', 'type' => 'percentage', 'value' => 10, 'is_active' => true],
            ['name' => 'Spring Sale', 'code' => 'SPRING15', 'type' => 'percentage', 'value' => 15, 'is_active' => true],
            ['name' => 'Coast Promo', 'code' => 'COAST5', 'type' => 'fixed', 'value' => 5, 'is_active' => true],
        ];

        foreach ($coupons as $couponData) {
            Coupon::updateOrCreate(
                ['code' => $couponData['code']],
                ['admin_id' => $admin->id] + $couponData
            );
        }

        $specialCoupons = [
            ['customer_email' => 'customer1@example.com', 'name' => 'VIP Customer Offer', 'code' => 'VIP25', 'type' => 'percentage', 'value' => 25, 'is_active' => true],
            ['customer_email' => 'customer2@example.com', 'name' => 'Loyalty Reward', 'code' => 'LOYAL20', 'type' => 'percentage', 'value' => 20, 'is_active' => true],
            ['customer_email' => 'customer3@example.com', 'name' => 'Basket Bonus', 'code' => 'BASKET12', 'type' => 'fixed', 'value' => 12, 'is_active' => true],
        ];

        foreach ($specialCoupons as $couponData) {
            $customer = Customer::query()
                ->whereHas('user', fn ($query) => $query->where('email', $couponData['customer_email']))
                ->firstOrFail();

            unset($couponData['customer_email']);

            SpecialCoupon::updateOrCreate(
                ['code' => $couponData['code']],
                [
                    'admin_id' => $admin->id,
                    'customer_id' => $customer->id,
                ] + $couponData
            );
        }
    }
}
