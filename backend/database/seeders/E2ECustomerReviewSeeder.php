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
 * Two customers for the customer E2E review flows (tests/reviews.e2e.ts), each
 * with their own received order, so no other test sees their rows:
 * - review-states@example.com received a Gift Basket, whose review staff hid for
 *   personal data after replying to it publicly, and a Ceramic Vase they have not
 *   reviewed. Their order already
 *   has a store rating, so the store rating prompt never covers their review form.
 * - store-feedback@example.com received a Copper Tray and has not rated the
 *   store, so the store rating prompt asks about that order.
 * Neither review is public, and the store rating has no text, so the product
 * pages and the home page's ratings stay as other tests expect.
 * A separate shopper has public reviews at both shop filter thresholds.
 * This seeder is invoked only by the customer E2E stack.
 */
class E2ECustomerReviewSeeder extends Seeder
{
    public function run(): void
    {
        $adminId = User::query()->where('type', 'admin')->value('id');

        $reviewStates = $this->customer('review-states@example.com', 'Nour', 'Khalil', '0999777771');
        $giftBasket = Product::query()->where('name', 'Gift Basket')->firstOrFail();
        $vase = Product::query()->where('name', 'Ceramic Vase')->firstOrFail();
        $order = $this->receivedOrder($reviewStates, [$giftBasket, $vase]);
        RateFeedbackProduct::query()->updateOrCreate([
            'customer_id' => $reviewStates->id,
            'product_id' => $giftBasket->id,
        ], [
            'feedback' => 'رقم هاتفي للتواصل معي: 0999777771',
            'rate' => 4,
            'status' => 'rejected',
            'submitted_at' => now()->subDay(),
            'moderation_reason' => 'personal_data',
            'moderated_at' => now(),
            'moderated_by' => $adminId,
            // Written before the review was hidden: it stays with staff (ADR 0031).
            'public_reply' => 'شكراً لك، سنتواصل معك على رقمك قريباً.',
            'public_reply_at' => now()->subDay()->addHour(),
            'public_reply_by' => $adminId,
        ]);
        RateFeedback::query()->updateOrCreate([
            'customer_id' => $reviewStates->id,
            'cart_id' => $order->id,
        ], [
            'feedback' => null,
            'rate' => 5,
            'status' => 'published',
            'submitted_at' => now(),
        ]);

        $storeFeedback = $this->customer('store-feedback@example.com', 'Sami', 'Nasser', '0999777772');
        $this->receivedOrder($storeFeedback, [Product::query()->where('name', 'Copper Tray')->firstOrFail()]);

        $shopper = $this->customer('shop-ratings@example.com', 'Dima', 'Saleh', '0999777789');
        // Keep the tray and lantern among the four featured products for wishlist journeys.
        $ratings = [
            'Copper Tray' => 5, 'Damascus Lantern' => 5,
            'Ramadan Candle Set' => 4, 'Wooden Box' => 4,
            'Limited Quantity Bowl' => 3,
        ];
        $products = Product::query()->whereIn('name', array_keys($ratings))->get();
        $this->receivedOrder($shopper, $products->all());
        foreach ($products as $product) {
            RateFeedbackProduct::query()->updateOrCreate([
                'customer_id' => $shopper->id,
                'product_id' => $product->id,
            ], [
                'rate' => $ratings[$product->name],
                'status' => 'published',
                'submitted_at' => now(),
            ]);
        }
    }

    private function customer(string $email, string $firstName, string $lastName, string $phone): Customer
    {
        $user = User::query()->updateOrCreate(['email' => $email], [
            'first_name' => $firstName,
            'last_name' => $lastName,
            'phone' => $phone,
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        return Customer::query()->firstOrCreate(['user_id' => $user->id]);
    }

    /**
     * @param  list<Product>  $products
     */
    private function receivedOrder(Customer $customer, array $products): Cart
    {
        $total = array_sum(array_map(fn (Product $product): float => (float) $product->new_price, $products));
        $cart = Cart::query()->updateOrCreate(['customer_id' => $customer->id], [
            'status' => 'completed',
            'coupon_name' => null,
            'total_price_before_coupon' => $total,
            'total_price_after_coupon' => $total,
            'placed_at' => now()->subDays(3),
            'shipped_at' => now()->subDays(2),
        ]);

        foreach ($products as $product) {
            ProductCart::query()->updateOrCreate([
                'cart_id' => $cart->id,
                'product_id' => $product->id,
            ], [
                'count' => 1,
                'sum_price' => $product->new_price,
                'product_snapshot' => [
                    'product_id' => $product->id,
                    'code' => $product->code,
                    'name' => $product->name,
                    'image' => $product->image,
                    'price' => number_format((float) $product->new_price, 2, '.', ''),
                    'category' => $product->category?->name,
                ],
            ]);
        }

        return $cart;
    }
}
