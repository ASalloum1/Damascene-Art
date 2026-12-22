<?php

namespace Tests\Feature\customers;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\RateFeedbackProduct;
use App\Models\User;
use App\Support\ReviewVisibility;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ProductReviewsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_a_product_page_lists_its_visible_reviews_newest_first_with_a_summary(): void
    {
        $this->freezeSecond();
        [$product, $other] = $this->twoProducts();
        [, $rama] = $this->customer('Rama', 'Ali', 'rama@example.com');
        [, $omar] = $this->customer('Omar', 'Khaled', 'omar@example.com');
        [, $lina] = $this->customer('Lina', 'Saad', 'lina@example.com');

        $this->review($product, $rama, 5, 'Lovely engraving.', 'published', now()->subDays(2), reply: 'Thank you, Rama.');
        $this->review($product, $omar, 2, 'Arrived late.', 'pending', now()->subDays(ReviewVisibility::AUTO_PUBLISH_DAYS + 1));
        $this->review($product, $lina, 4, 'Still waiting for review.', 'pending', now()->subDay());
        $this->review($product, $lina, 1, 'Spam link here.', 'rejected', now()->subDays(10));
        $this->review($other, $rama, 3, 'Other product.', 'published', now()->subDays(3));
        RateFeedbackProduct::query()->forceCreate([
            'product_id' => $product->id, 'rate' => 1, 'feedback' => 'No customer behind this one.', 'status' => 'published', 'submitted_at' => now(),
        ]);

        $this->getJson("/api/customers/products/{$product->id}/reviews")
            ->assertOk()
            ->assertJsonPath('data.summary', [
                'average' => 3.5,
                'count' => 2,
                'distribution' => ['5' => 1, '4' => 0, '3' => 0, '2' => 1, '1' => 0],
            ])
            ->assertJsonPath('data.reviews', [
                [
                    'author' => 'Rama A.',
                    'rating' => 5,
                    'text' => 'Lovely engraving.',
                    'submitted_at' => now()->subDays(2)->toIso8601String(),
                    'reply' => ['text' => 'Thank you, Rama.', 'replied_at' => now()->subDay()->toIso8601String()],
                ],
                [
                    'author' => 'Omar K.',
                    'rating' => 2,
                    'text' => 'Arrived late.',
                    'submitted_at' => now()->subDays(ReviewVisibility::AUTO_PUBLISH_DAYS + 1)->toIso8601String(),
                    'reply' => null,
                ],
            ]);
    }

    public function test_shop_ratings_average_only_public_reviews_and_leave_unrated_products_unrated(): void
    {
        [$tray, $lantern] = $this->twoProducts();
        [, $rama] = $this->customer('Rama', 'Ali', 'rama@example.com');
        [, $omar] = $this->customer('Omar', 'Khaled', 'omar@example.com');
        [, $lina] = $this->customer('Lina', 'Saad', 'lina@example.com');
        $this->review($tray, $rama, 5, 'Published.', 'published', now());
        $this->review($tray, $omar, 2, 'Auto-published.', 'pending', now()->subDays(ReviewVisibility::AUTO_PUBLISH_DAYS + 1));
        $this->review($tray, $lina, 1, 'Waiting.', 'pending', now());
        $this->review($lantern, $rama, 5, 'Hidden.', 'rejected', now()->subDays(10));

        $this->getJson('/api/customers/search')->assertOk()
            ->assertJsonPath('data.products.*.name', ['Copper Tray', 'Damascus Lantern'])
            ->assertJsonPath('data.products.*.average_rate', [3.5, null]);

        $this->getJson("/api/customers/products/{$lantern->id}/similar")->assertOk()
            ->assertJsonPath('data.products.*.id', [$tray->id])
            ->assertJsonPath('data.products.*.average_rate', [3.5]);
        $this->getJson("/api/customers/products/{$tray->id}/similar")->assertOk()
            ->assertJsonPath('data.products.*.id', [$lantern->id])
            ->assertJsonPath('data.products.*.average_rate', [null]);
    }

    public function test_a_star_filter_lists_only_that_rating_while_the_summary_counts_every_review(): void
    {
        $this->freezeSecond();
        [$product] = $this->twoProducts();
        [, $rama] = $this->customer('Rama', 'Ali', 'rama@example.com');
        [, $omar] = $this->customer('Omar', 'Khaled', 'omar@example.com');
        [, $lina] = $this->customer('Lina', 'Saad', 'lina@example.com');
        $this->review($product, $rama, 5, 'Lovely engraving.', 'published', now()->subDays(3));
        $this->review($product, $omar, 3, 'Smaller than expected.', 'published', now()->subDays(2));
        $this->review($product, $lina, 5, 'Second one for my sister.', 'published', now()->subDay());

        $this->getJson("/api/customers/products/{$product->id}/reviews?rating=5")
            ->assertOk()
            ->assertJsonPath('data.summary.count', 3)
            ->assertJsonPath('data.summary.distribution.3', 1)
            ->assertJsonPath('data.reviews.*.text', ['Second one for my sister.', 'Lovely engraving.']);
        $this->getJson("/api/customers/products/{$product->id}/reviews?rating=3")
            ->assertJsonPath('data.reviews.*.text', ['Smaller than expected.']);
        $this->getJson("/api/customers/products/{$product->id}/reviews?rating=1")
            ->assertJsonPath('data.reviews', [])
            ->assertJsonPath('data.summary.count', 3);
        $this->getJson("/api/customers/products/{$product->id}/reviews?rating=6")
            ->assertUnprocessable()
            ->assertJsonValidationErrors('rating');
    }

    public function test_a_pending_review_appears_after_seven_days_and_a_hidden_one_never_does(): void
    {
        $this->freezeSecond();
        [$product] = $this->twoProducts();
        [, $rama] = $this->customer('Rama', 'Ali', 'rama@example.com');
        [, $omar] = $this->customer('Omar', 'Khaled', 'omar@example.com');
        $this->review($product, $rama, 4, 'Waiting.', 'pending', now());
        $this->review($product, $omar, 1, 'Hidden for abuse.', 'rejected', now());

        $this->travel(ReviewVisibility::AUTO_PUBLISH_DAYS * 24 * 60 - 1)->minutes();
        $this->getJson("/api/customers/products/{$product->id}/reviews")->assertJsonPath('data.summary.count', 0);

        $this->travel(1)->minutes();
        $this->getJson("/api/customers/products/{$product->id}/reviews")
            ->assertJsonPath('data.summary.count', 1)
            ->assertJsonPath('data.reviews.0.text', 'Waiting.');

        $this->travel(60)->days();
        $this->getJson("/api/customers/products/{$product->id}/reviews")->assertJsonPath('data.summary.count', 1);
    }

    public function test_only_a_customer_who_received_the_product_can_review_it(): void
    {
        [$product, $other] = $this->twoProducts();
        [$receivedUser, $received] = $this->customer('Rama', 'Ali', 'received@example.com');
        [$returnedUser, $returned] = $this->customer('Omar', 'Khaled', 'returned@example.com');
        [$processingUser, $processing] = $this->customer('Lina', 'Saad', 'processing@example.com');
        [$otherProductUser, $otherProduct] = $this->customer('Sami', 'Haddad', 'other@example.com');
        $this->order($received, $product, 'completed');
        $this->order($returned, $product, 'returned');
        $this->order($processing, $product, 'processing');
        $this->order($otherProduct, $other, 'completed');

        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 5])->assertUnauthorized();

        foreach ([$processingUser, $otherProductUser] as $user) {
            $this->signInPortal($user);
            $this->getJson("/api/customers/products/{$product->id}/reviews/mine")
                ->assertOk()
                ->assertJsonPath('data.eligible', false)
                ->assertJsonPath('data.review', null)
                // The review form takes its text limit and the moderation periods from here.
                ->assertJsonPath('data.rules', ['product_text_max' => 2000, 'store_text_max' => 500, 'decision_hours' => 72, 'auto_publish_days' => 7]);
            $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 5, 'text' => 'Never got it.'])
                ->assertForbidden();
        }

        $this->signInPortal($receivedUser);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 6])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('rating');
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 4, 'text' => str_repeat('a', 2001)])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('text');
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 4, 'text' => 'Beautiful tray.'])
            ->assertCreated()
            ->assertJsonPath('data.review.rating', 4)
            ->assertJsonPath('data.review.text', 'Beautiful tray.')
            ->assertJsonPath('data.review.status', 'pending');
        $this->getJson("/api/customers/products/{$product->id}/reviews/mine")
            ->assertOk()
            ->assertJsonPath('data.eligible', true)
            ->assertJsonPath('data.review.status', 'pending')
            ->assertJsonPath('data.review.hidden_reason', null);

        $this->signInPortal($returnedUser);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 2, 'text' => 'Returned it.'])
            ->assertCreated();

        $this->assertSame(0, RateFeedbackProduct::query()->where('customer_id', $processing->id)->count());
    }

    public function test_sending_a_review_again_edits_it_and_sends_it_back_to_review(): void
    {
        $this->freezeSecond();
        [$product] = $this->twoProducts();
        [$user, $customer] = $this->customer('Rama', 'Ali', 'rama@example.com');
        $this->order($customer, $product, 'completed');
        $published = $this->review($product, $customer, 5, 'First impression.', 'published', now()->subDays(20));

        $this->signInPortal($user);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 2, 'text' => 'It cracked.'])
            ->assertOk()
            ->assertJsonPath('data.review.status', 'pending');

        $this->assertSame(1, RateFeedbackProduct::query()->where('customer_id', $customer->id)->count());
        $this->assertSame('It cracked.', $published->fresh()->feedback);
        $this->getJson("/api/customers/products/{$product->id}/reviews")->assertJsonPath('data.summary.count', 0);

        $this->travel(ReviewVisibility::AUTO_PUBLISH_DAYS)->days();
        $this->getJson("/api/customers/products/{$product->id}/reviews")
            ->assertJsonPath('data.summary.count', 1)
            ->assertJsonPath('data.reviews.0.text', 'It cracked.');

        $published->fresh()->forceFill(['status' => 'rejected', 'moderation_reason' => 'abuse'])->save();
        $this->signInPortal($user); // The session lapsed during the week that passed.
        $this->getJson("/api/customers/products/{$product->id}/reviews/mine")
            ->assertJsonPath('data.review.status', 'hidden')
            ->assertJsonPath('data.review.hidden_reason', 'abuse');
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 3, 'text' => 'Rewritten politely.'])
            ->assertOk()
            ->assertJsonPath('data.review.status', 'pending')
            ->assertJsonPath('data.review.hidden_reason', null);
    }

    public function test_a_hidden_product_has_no_public_reviews(): void
    {
        [$product] = $this->twoProducts();
        $product->forceFill(['status' => 'hidden'])->save();

        $this->getJson("/api/customers/products/{$product->id}/reviews")->assertNotFound();
        $this->getJson('/api/customers/products/999999/reviews')->assertNotFound();
    }

    /**
     * @return array{0: Product, 1: Product}
     */
    private function twoProducts(): array
    {
        [, , $store] = $this->createStoreManagerWithStore();

        return [
            $this->createProduct($store, 'Copper Tray', 80, 65, 5, 'Traditional Gifts'),
            $this->createProduct($store, 'Damascus Lantern', 95, 79, 5, 'Traditional Gifts'),
        ];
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

    private function order(Customer $customer, Product $product, string $status): Cart
    {
        $cart = Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => $status,
            'total_price_before_coupon' => 65,
            'total_price_after_coupon' => 65,
        ]);
        ProductCart::query()->create([
            'cart_id' => $cart->id,
            'count' => 1,
            'sum_price' => 65,
            'product_id' => $product->id,
        ]);

        return $cart;
    }

    private function review(Product $product, Customer $customer, int $rate, string $text, string $status, $submittedAt, ?string $reply = null): RateFeedbackProduct
    {
        return RateFeedbackProduct::query()->forceCreate([
            'product_id' => $product->id,
            'customer_id' => $customer->id,
            'rate' => $rate,
            'feedback' => $text,
            'status' => $status,
            'submitted_at' => $submittedAt,
            'public_reply' => $reply,
            'public_reply_at' => $reply ? now()->subDay() : null,
        ]);
    }
}
