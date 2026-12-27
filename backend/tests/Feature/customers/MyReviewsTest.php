<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class MyReviewsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_a_customer_sees_only_their_own_product_and_store_reviews_with_status(): void
    {
        $this->freezeSecond();
        [$user, $customer] = $this->createCustomer('rama@example.com');
        [, $omar] = $this->createCustomer('omar@example.com');
        [, , $store] = $this->createStoreManagerWithStore();
        $tray = $this->createProduct($store, 'Copper Tray', 80, 65, 5, 'Traditional Gifts');
        $lantern = $this->createProduct($store, 'Damascus Lantern', 95, 79, 5, 'Traditional Gifts');
        $lantern->update(['name_en' => 'Pierced Brass Lantern']);
        $order = Cart::query()->forceCreate(['customer_id' => $customer->id, 'status' => 'completed', 'order_number' => 'DA-20261201-0001']);

        RateFeedbackProduct::query()->forceCreate([
            'product_id' => $tray->id, 'customer_id' => $customer->id, 'rate' => 5, 'feedback' => 'Lovely.',
            'status' => 'published', 'submitted_at' => now()->subDays(5),
            'public_reply' => 'Thank you.', 'public_reply_at' => now()->subDays(4),
        ]);
        RateFeedbackProduct::query()->forceCreate([
            'product_id' => $lantern->id, 'customer_id' => $customer->id, 'rate' => 1, 'feedback' => 'Buy at example.com',
            'status' => 'rejected', 'moderation_reason' => 'spam', 'submitted_at' => now()->subDays(2),
        ]);
        RateFeedbackProduct::query()->forceCreate([
            'product_id' => $tray->id, 'customer_id' => $omar->id, 'rate' => 2, 'feedback' => 'Not mine.',
            'status' => 'published', 'submitted_at' => now(),
        ]);
        RateFeedback::query()->forceCreate([
            'customer_id' => $customer->id, 'cart_id' => $order->id, 'rate' => 4, 'feedback' => 'Fast.',
            'status' => 'pending', 'submitted_at' => now()->subDay(),
        ]);
        RateFeedback::query()->forceCreate([
            'customer_id' => $omar->id, 'rate' => 3, 'feedback' => 'Not mine either.', 'status' => 'published', 'submitted_at' => now(),
        ]);

        $this->getJson('/api/customers/reviews/mine')->assertUnauthorized();

        $this->signInPortal($user);
        $response = $this->getJson('/api/customers/reviews/mine')->assertOk();
        // A waiting review's note takes the moderation periods from here.
        $response->assertJsonPath('data.rules.decision_hours', 72)->assertJsonPath('data.rules.auto_publish_days', 7);

        $this->assertSame(['Damascus Lantern', 'Copper Tray'], array_column(array_column($response->json('data.product_reviews'), 'product'), 'name'));
        $response
            ->assertJsonPath('data.product_reviews.0.product.id', $lantern->id)
            ->assertJsonPath('data.product_reviews.*.product.english_name', ['Pierced Brass Lantern', null])
            ->assertJsonPath('data.product_reviews.0.status', 'hidden')
            ->assertJsonPath('data.product_reviews.0.hidden_reason', 'spam')
            ->assertJsonPath('data.product_reviews.1.status', 'published')
            ->assertJsonPath('data.product_reviews.1.reply', ['text' => 'Thank you.', 'replied_at' => now()->subDays(4)->toIso8601String()])
            ->assertJsonPath('data.store_reviews', [[
                'order' => ['id' => $order->id, 'order_number' => 'DA-20261201-0001'],
                'rating' => 4,
                'text' => 'Fast.',
                'status' => 'pending',
                'hidden_reason' => null,
                'submitted_at' => now()->subDay()->toIso8601String(),
                'reply' => null,
            ]])
            ->assertJsonMissing(['text' => 'Not mine.'])
            ->assertJsonMissing(['text' => 'Not mine either.']);
    }

    public function test_a_reply_written_before_a_review_was_hidden_stays_with_staff(): void
    {
        [$user, $customer] = $this->createCustomer('rama@example.com');
        [, , $store] = $this->createStoreManagerWithStore();
        $lantern = $this->createProduct($store, 'Damascus Lantern', 95, 79, 5, 'Traditional Gifts');
        $order = Cart::query()->forceCreate(['customer_id' => $customer->id, 'status' => 'completed', 'order_number' => 'DA-20261201-0002']);
        $order->productCarts()->create(['product_id' => $lantern->id, 'quantity' => 1, 'price' => 79]);
        // Owner, 2026-12-10 (ADR 0031): the reply stays visible to staff only while the review is hidden.
        RateFeedbackProduct::query()->forceCreate([
            'product_id' => $lantern->id, 'customer_id' => $customer->id, 'rate' => 1, 'feedback' => 'Call me on 0999.',
            'status' => 'rejected', 'moderation_reason' => 'personal_data', 'submitted_at' => now()->subDays(2),
            'public_reply' => 'Written before it was hidden.', 'public_reply_at' => now()->subDays(2),
        ]);
        RateFeedback::query()->forceCreate([
            'customer_id' => $customer->id, 'cart_id' => $order->id, 'rate' => 2, 'feedback' => 'Slow.',
            'status' => 'rejected', 'moderation_reason' => 'off_topic', 'submitted_at' => now()->subDay(),
            'public_reply' => 'Also written before.', 'public_reply_at' => now()->subDay(),
        ]);

        $this->signInPortal($user);
        $this->getJson('/api/customers/reviews/mine')->assertOk()
            ->assertJsonPath('data.product_reviews.0.status', 'hidden')
            ->assertJsonPath('data.product_reviews.0.reply', null)
            ->assertJsonPath('data.store_reviews.0.status', 'hidden')
            ->assertJsonPath('data.store_reviews.0.reply', null)
            ->assertJsonMissing(['text' => 'Written before it was hidden.'])
            ->assertJsonMissing(['text' => 'Also written before.']);
        $this->getJson("/api/customers/products/{$lantern->id}/reviews/mine")->assertOk()
            ->assertJsonPath('data.review.status', 'hidden')
            ->assertJsonPath('data.review.reply', null);
    }
}
