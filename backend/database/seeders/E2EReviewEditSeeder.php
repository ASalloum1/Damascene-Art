<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Gives the customer E2E review-edit flow its own customer and product: a
 * received Wall Hanging with a published review. Editing it sends it back to
 * moderation, which then changes only this product's page, so tests that open
 * other products see the same reviews whatever order they run in. The order
 * already has a store rating without text, so the store rating prompt never
 * covers the review form and the home page's ratings do not change.
 * This seeder is invoked only by the customer E2E stack.
 */
class E2EReviewEditSeeder extends Seeder
{
    public function run(): void
    {
        $product = Product::query()->where('name', 'Wall Hanging')->firstOrFail();

        $user = User::query()->updateOrCreate([
            'email' => 'review-edit@example.com',
        ], [
            'first_name' => 'Lina',
            'last_name' => 'Haddad',
            'phone' => '0999666666',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);
        $customer = Customer::query()->firstOrCreate(['user_id' => $user->id]);

        $cart = Cart::query()->updateOrCreate([
            'customer_id' => $customer->id,
        ], [
            'status' => 'completed',
            'coupon_name' => null,
            'total_price_before_coupon' => 58,
            'total_price_after_coupon' => 58,
            'placed_at' => now(),
            'shipped_at' => now(),
        ]);
        ProductCart::query()->updateOrCreate([
            'cart_id' => $cart->id,
            'product_id' => $product->id,
        ], [
            'count' => 1,
            'sum_price' => 58,
            'product_snapshot' => [
                'product_id' => $product->id,
                'code' => $product->code,
                'name' => $product->name,
                'image' => $product->image,
                'price' => '58.00',
                'category' => $product->category?->name,
            ],
        ]);

        RateFeedbackProduct::query()->updateOrCreate([
            'customer_id' => $customer->id,
            'product_id' => $product->id,
        ], [
            'feedback' => 'ألوان المعلقة دافئة كما في الصور.',
            'rate' => 5,
            'status' => 'published',
            'submitted_at' => now(),
        ]);

        RateFeedback::query()->updateOrCreate([
            'customer_id' => $customer->id,
            'cart_id' => $cart->id,
        ], [
            'feedback' => null,
            'rate' => 5,
            'status' => 'published',
            'submitted_at' => now(),
        ]);
    }
}
