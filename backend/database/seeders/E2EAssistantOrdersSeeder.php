<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\User;
use Illuminate\Database\Seeder;

/** Three deliveries of the home page's boxes, for the assistant's choice (#199). */
class E2EAssistantOrdersSeeder extends Seeder
{
    public function run(): void
    {
        $user = User::query()->create([
            'email' => 'assistant-orders@example.com', 'password' => 'password123',
            'first_name' => 'Rana', 'last_name' => 'Ali', 'phone' => '0999777199',
            'type' => 'customers', 'status' => 'active',
        ]);
        $customer = Customer::query()->create(['user_id' => $user->id]);
        $boxes = Product::query()->whereIn('name', array_keys(E2ECustomerSceneProductsSeeder::PRODUCTS))
            ->where('name', 'like', 'صندوق%')->orderBy('id')->get();
        foreach ($boxes as $index => $box) {
            $day = now()->subDays(7 * $index + 1);
            $order = Cart::query()->create([
                'customer_id' => $customer->id, 'status' => 'completed', 'placed_at' => $day->copy()->subDays(2),
                'completed_at' => $day, 'total_price_before_coupon' => $box->new_price, 'total_price_after_coupon' => $box->new_price,
            ]);
            $order->productCarts()->create([
                'product_id' => $box->id, 'count' => 1, 'sum_price' => $box->new_price,
                'product_snapshot' => ['name' => $box->name, 'english_name' => $box->english_name, 'image' => $box->image],
            ]);
        }
    }
}
