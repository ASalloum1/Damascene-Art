<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\RateFeedback;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Three published store ratings with text, each older than Rama's from
 * CustomerActivitySeeder, so the home page's three-rating limit has a fourth
 * eligible rating to leave out (tests/reviews.e2e.ts). Each rates a received
 * order: a rating without one never publishes (ADR 0031).
 * This seeder is invoked only by the customer E2E stack.
 */
class E2EHomeHighlightsSeeder extends Seeder
{
    private const RATINGS = [
        ['highlight-one@example.com', 'Hala', 'Saeed', '0999555551', 'وصل الطلب في موعده.', 1],
        ['highlight-two@example.com', 'Omar', 'Kassem', '0999555552', 'خدمة لطيفة وسريعة.', 2],
        ['highlight-three@example.com', 'Dana', 'Aziz', '0999555553', 'تعامل جيد.', 3],
    ];

    public function run(): void
    {
        foreach (self::RATINGS as [$email, $firstName, $lastName, $phone, $text, $daysAgo]) {
            $user = User::query()->updateOrCreate(['email' => $email], [
                'first_name' => $firstName,
                'last_name' => $lastName,
                'phone' => $phone,
                'password' => 'password123',
                'address' => 'Damascus',
                'type' => 'customers',
                'status' => 'active',
            ]);
            $customer = Customer::query()->firstOrCreate(['user_id' => $user->id]);

            $order = Cart::query()->updateOrCreate(['customer_id' => $customer->id], [
                'status' => 'completed',
                'total_price_before_coupon' => 40,
                'total_price_after_coupon' => 40,
                'placed_at' => now()->subDays($daysAgo + 1),
                'shipped_at' => now()->subDays($daysAgo),
            ]);

            RateFeedback::query()->updateOrCreate([
                'customer_id' => $customer->id,
                'cart_id' => $order->id,
            ], [
                'feedback' => $text,
                'rate' => 4,
                'status' => 'published',
                'submitted_at' => now()->subDays($daysAgo),
            ]);
        }
    }
}
