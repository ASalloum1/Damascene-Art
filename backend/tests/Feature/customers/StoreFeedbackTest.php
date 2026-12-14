<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\RateFeedback;
use App\Models\User;
use App\Services\customers\CustomerReviewService;
use App\Support\ReviewVisibility;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class StoreFeedbackTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_the_newest_received_order_without_a_store_rating_waits_for_one(): void
    {
        $this->freezeSecond();
        [$user, $customer] = $this->customer('Rama', 'Ali', 'rama@example.com');
        [, $omar] = $this->customer('Omar', 'Khaled', 'omar@example.com');
        $older = $this->order($customer, 'completed', now()->subDays(10));
        $newest = $this->order($customer, 'delivered', now()->subDays(2));
        $this->order($customer, 'processing', now());
        $this->order($customer, 'completed', now()->subDays(CustomerReviewService::STORE_PROMPT_DAYS + 1));
        $this->order($omar, 'completed', now());

        $this->getJson('/api/customers/store-feedback/pending')->assertUnauthorized();

        $this->signInPortal($user);
        $this->getJson('/api/customers/store-feedback/pending')
            ->assertOk()
            // The prompt takes its text limit from here.
            ->assertJsonPath('data.rules.store_text_max', 500)
            ->assertJsonPath('data.order', [
                'id' => $newest->id,
                'order_number' => $newest->order_number,
                'delivered_at' => now()->subDays(2)->toIso8601String(),
            ]);

        $this->postJson('/api/customers/store-feedback', ['order_id' => $newest->id, 'rating' => 5])->assertCreated();
        $this->getJson('/api/customers/store-feedback/pending')->assertJsonPath('data.order.id', $older->id);

        $this->postJson('/api/customers/store-feedback', ['order_id' => $older->id, 'rating' => 4])->assertCreated();
        $this->getJson('/api/customers/store-feedback/pending')->assertJsonPath('data.order', null);
    }

    public function test_a_customer_rates_the_store_once_per_received_order_of_their_own(): void
    {
        [$user, $customer] = $this->customer('Rama', 'Ali', 'rama@example.com');
        [, $omar] = $this->customer('Omar', 'Khaled', 'omar@example.com');
        $received = $this->order($customer, 'completed');
        $returned = $this->order($customer, 'returned');
        $processing = $this->order($customer, 'processing');
        $someoneElses = $this->order($omar, 'completed');

        $this->postJson('/api/customers/store-feedback', ['order_id' => $received->id, 'rating' => 5])->assertUnauthorized();

        $this->signInPortal($user);
        foreach ([$processing, $someoneElses] as $order) {
            $this->postJson('/api/customers/store-feedback', ['order_id' => $order->id, 'rating' => 5])
                ->assertUnprocessable()
                ->assertJsonValidationErrors('order_id');
        }
        $this->postJson('/api/customers/store-feedback', ['order_id' => $received->id, 'rating' => 0, 'text' => str_repeat('a', 501)])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['rating', 'text']);

        $this->postJson('/api/customers/store-feedback', ['order_id' => $received->id, 'rating' => 4, 'text' => ' Fast and careful. '])
            ->assertCreated()
            ->assertJsonPath('data.review.rating', 4)
            ->assertJsonPath('data.review.text', 'Fast and careful.')
            ->assertJsonPath('data.review.status', 'pending');
        $this->postJson('/api/customers/store-feedback', ['order_id' => $received->id, 'rating' => 1])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('order_id');
        $this->postJson('/api/customers/store-feedback', ['order_id' => $returned->id, 'rating' => 2])->assertCreated();

        $this->assertSame(2, RateFeedback::query()->where('customer_id', $customer->id)->count());
        $this->assertSame(0, RateFeedback::query()->where('cart_id', $someoneElses->id)->count());

        $orders = collect($this->getJson('/api/customers/orders')->assertOk()->json('data.orders'))->keyBy('id');
        $this->assertSame(['rating' => 4, 'status' => 'pending'], $orders[$received->id]['store_review']);
        $this->assertNull($orders[$processing->id]['store_review']);
    }

    public function test_the_home_page_shows_the_newest_visible_store_ratings_of_received_orders_that_have_text(): void
    {
        $this->freezeSecond();
        $waitedAWeek = now()->subDays(ReviewVisibility::AUTO_PUBLISH_DAYS + 1);
        [, $rama] = $this->customer('Rama', 'Ali', 'rama@example.com');
        [, $omar] = $this->customer('Omar', 'Khaled', 'omar@example.com');
        [, $lina] = $this->customer('Lina', 'Saad', 'lina@example.com');
        $this->storeReview($lina, 5, 'Older delivery.', 'published', $waitedAWeek->copy()->subDay(), $this->order($lina, 'completed'));
        $this->storeReview($lina, 1, 'Damaged box.', 'published', now()->subHours(2), $this->order($lina, 'completed'));
        $this->storeReview($rama, 5, 'Beautiful wrapping.', 'published', now()->subDays(3), $this->order($rama, 'completed'));
        $this->storeReview($omar, 3, 'Slow courier.', 'pending', $waitedAWeek, $this->order($omar, 'returned'));
        $this->storeReview($lina, 4, 'Not decided yet.', 'pending', now()->subDay(), $this->order($lina, 'completed'));
        $this->storeReview($lina, 1, 'Call me on 0999.', 'rejected', $waitedAWeek, $this->order($lina, 'completed'));
        $this->storeReview($lina, 5, null, 'published', now(), $this->order($lina, 'completed'));
        $this->storeReview($lina, 5, '   ', 'published', now(), $this->order($lina, 'completed'));
        // No received order behind it: an older rating, or one from before store ratings were tied to orders.
        $this->storeReview($lina, 5, 'Rated before any delivery.', 'published', now());

        $this->getJson('/api/customers/store-feedback/highlights')
            ->assertOk()
            ->assertJsonPath('data.reviews', [
                ['author' => 'Lina S.', 'rating' => 1, 'text' => 'Damaged box.', 'submitted_at' => now()->subHours(2)->toIso8601String()],
                ['author' => 'Rama A.', 'rating' => 5, 'text' => 'Beautiful wrapping.', 'submitted_at' => now()->subDays(3)->toIso8601String()],
                ['author' => 'Omar K.', 'rating' => 3, 'text' => 'Slow courier.', 'submitted_at' => $waitedAWeek->toIso8601String()],
            ]);
    }

    /**
     * @return array{0: User, 1: Customer}
     */
    private function customer(string $first, string $last, string $email): array
    {
        [$user, $customer] = $this->createCustomer($email);
        $user->forceFill(['first_name' => $first, 'last_name' => $last])->save();

        return [$user, $customer];
    }

    private function order(Customer $customer, string $status, $updatedAt = null): Cart
    {
        return Cart::query()->forceCreate([
            'customer_id' => $customer->id,
            'status' => $status,
            'order_number' => 'DA-'.fake()->unique()->numerify('#####'),
            'total_price_before_coupon' => 65,
            'total_price_after_coupon' => 65,
            'placed_at' => ($updatedAt ?? now())->copy()->subDays(3),
            'updated_at' => $updatedAt ?? now(),
        ]);
    }

    private function storeReview(Customer $customer, int $rate, ?string $text, string $status, $submittedAt, ?Cart $order = null): RateFeedback
    {
        return RateFeedback::query()->forceCreate([
            'customer_id' => $customer->id,
            'cart_id' => $order?->id,
            'rate' => $rate,
            'feedback' => $text,
            'status' => $status,
            'submitted_at' => $submittedAt,
        ]);
    }
}
