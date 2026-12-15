<?php

namespace Tests\Feature\reviews;

use App\Jobs\AnalyseReviewEmotions;
use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\reviews\ReviewEmotionAnalyser;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Fakes\FakeReviewEmotionAnalyser;
use Tests\TestCase;

/**
 * Emotion analysis of product reviews and store ratings (ADR 0033): the server sends
 * reviews to the one analyser interface after saving them, and only staff who may see
 * the results get them.
 */
class ReviewEmotionAnalysisTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_staff_see_the_active_emotions_the_analyser_found_with_its_model_and_time(): void
    {
        $this->freezeSecond();
        $analyser = new FakeReviewEmotionAnalyser(['disgust' => 0.58, 'anger' => 0.91]);
        $this->app->instance(ReviewEmotionAnalyser::class, $analyser);
        [$product, $user, $customer] = $this->receivedProduct();

        $this->signInPortal($user);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 5, 'text' => 'Arrived dented and nobody answers.'])
            ->assertCreated();
        $this->assertSame(['Arrived dented and nobody answers.'], $analyser->texts);

        $this->signInPortal($this->createOnlineManager());
        $response = $this->getJson('/api/online-manager/reviews')->assertOk();

        $response->assertJsonPath('data.analysis', [
            'service' => 'available',
            'emotions' => [
                ['key' => 'anger', 'follow_up' => true],
                ['key' => 'disgust', 'follow_up' => true],
                ['key' => 'sadness', 'follow_up' => true],
                ['key' => 'fear', 'follow_up' => false],
                ['key' => 'surprise', 'follow_up' => false],
                ['key' => 'joy', 'follow_up' => false],
            ],
        ]);
        $review = collect($response->json('data.reviews'))->firstWhere('customer_user_id', $user->id);
        $this->assertSame([
            'status' => 'analysed',
            // Strongest first; only the emotions the model found active are stored.
            'emotions' => [['key' => 'anger', 'probability' => 0.91], ['key' => 'disgust', 'probability' => 0.58]],
            'model' => ['id' => 'fake-emotion-model', 'version' => '2026.12-test'],
            'analysed_at' => now()->toIso8601String(),
        ], $review['analysis']);
    }

    public function test_with_no_model_wired_a_review_saves_through_the_queue_and_stays_pending_quietly(): void
    {
        // Production's binding: no tuned model yet (#235). This is the normal case, so nothing may fail or shout.
        config(['queue.default' => 'database']);
        Log::spy();
        [$product, $user, $customer] = $this->receivedProduct();
        $order = $this->receivedOrder($customer);

        $this->signInPortal($user);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 2, 'text' => 'The engraving is faint.'])->assertCreated();
        $this->postJson('/api/customers/store-feedback', ['order_id' => $order->id, 'rating' => 4, 'text' => 'Careful packing.'])->assertCreated();
        $this->assertSame(2, DB::table('jobs')->count(), 'Each text review waits on the queue for its analysis.');

        // The worker runs inside the test process, which a full run grows past the worker's
        // default 128 MB; it would then stop with exit code 12 (Worker::EXIT_MEMORY_LIMIT).
        $this->artisan('queue:work', ['--stop-when-empty' => true, '--memory' => 4096])->assertExitCode(0);

        $this->assertSame(0, DB::table('jobs')->count());
        $this->assertSame(0, DB::table('failed_jobs')->count());
        Log::shouldNotHaveReceived('warning');
        Log::shouldNotHaveReceived('error');

        $this->signInPortal($this->createAdmin('central@example.com'));
        $response = $this->getJson('/api/admin/reviews')->assertOk()->assertJsonPath('data.analysis.service', 'unavailable');
        $mine = collect($response->json('data.reviews'))->where('customer_user_id', $user->id);
        $this->assertSame([['status' => 'pending'], ['status' => 'pending']], $mine->pluck('analysis')->values()->all());
        // The moderation status is untouched by the analysis (owner's rule 3).
        $this->assertSame(['pending', 'pending'], $mine->pluck('status')->values()->all());
    }

    public function test_a_failing_analyser_never_fails_the_save_and_the_review_stays_pending(): void
    {
        Log::spy();
        $this->app->instance(ReviewEmotionAnalyser::class, new FakeReviewEmotionAnalyser(fn () => throw new RuntimeException('model crashed')));
        [$product, $user] = $this->receivedProduct();

        $this->signInPortal($user);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 3, 'text' => 'Fine.'])
            ->assertCreated()
            ->assertJsonPath('data.review.text', 'Fine.');

        $this->assertSame('pending', RateFeedbackProduct::query()->sole()->analysis_status);
        Log::shouldHaveReceived('warning')->once();
    }

    public function test_stars_without_text_are_never_sent_to_the_analyser_and_read_as_no_text(): void
    {
        $analyser = new FakeReviewEmotionAnalyser(['joy' => 0.9]);
        $this->app->instance(ReviewEmotionAnalyser::class, $analyser);
        [$product, $user, $customer] = $this->receivedProduct();
        $order = $this->receivedOrder($customer);

        $this->signInPortal($user);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 1, 'text' => '   '])->assertCreated();
        $this->postJson('/api/customers/store-feedback', ['order_id' => $order->id, 'rating' => 5])->assertCreated();

        $this->assertSame([], $analyser->texts, 'No emotion is inferred from stars (owner\'s rule 4).');
        $this->signInPortal($this->createOnlineManager());
        $analyses = collect($this->getJson('/api/online-manager/reviews')->json('data.reviews'))->pluck('analysis')->all();
        $this->assertSame([['status' => 'no_text'], ['status' => 'no_text']], $analyses);
    }

    public function test_a_customer_edit_to_the_text_queues_a_new_analysis_and_a_stars_only_edit_keeps_the_result(): void
    {
        $analyser = new FakeReviewEmotionAnalyser(fn (string $text): array => str_contains($text, 'cracked') ? ['sadness' => 0.8] : ['joy' => 0.95]);
        $this->app->instance(ReviewEmotionAnalyser::class, $analyser);
        [$product, $user] = $this->receivedProduct();

        $this->signInPortal($user);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 5, 'text' => 'Lovely tray.'])->assertCreated();
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 2, 'text' => 'It cracked within a week.'])->assertOk();
        $this->assertSame(['sadness' => 0.8], RateFeedbackProduct::query()->sole()->analysis_emotions);

        // The analysis reads the text alone, so new stars on the same text keep it.
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 1, 'text' => 'It cracked within a week.'])->assertOk();
        $this->assertSame(['Lovely tray.', 'It cracked within a week.'], $analyser->texts);
        $this->assertSame('analysed', RateFeedbackProduct::query()->sole()->analysis_status);

        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 1])->assertOk();
        $review = RateFeedbackProduct::query()->sole();
        $this->assertSame(['no_text', null], [$review->analysis_status, $review->analysis_emotions]);
    }

    public function test_a_result_for_a_text_the_customer_changed_meanwhile_is_dropped(): void
    {
        [$product, , $customer] = $this->receivedProduct();
        $review = RateFeedbackProduct::query()->forceCreate([
            'product_id' => $product->id, 'customer_id' => $customer->id, 'rate' => 4, 'feedback' => 'First words.', 'status' => 'pending',
        ]);
        // The customer edits while the model is still reading the old text.
        $analyser = new FakeReviewEmotionAnalyser(function () use ($review): array {
            RateFeedbackProduct::query()->whereKey($review->id)->update(['feedback' => 'Second words.']);

            return ['anger' => 0.7];
        });

        (new AnalyseReviewEmotions($review))->handle($analyser);

        $fresh = $review->fresh();
        $this->assertSame(['pending', null], [$fresh->analysis_status, $fresh->analysis_emotions]);
    }

    public function test_the_command_queues_every_text_review_still_pending_once_a_model_is_wired(): void
    {
        [$product, $user, $customer] = $this->receivedProduct();
        $order = $this->receivedOrder($customer);
        $this->signInPortal($user);
        // Saved while no model answers: both stay pending.
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 2, 'text' => 'Faint engraving.'])->assertCreated();
        $this->postJson('/api/customers/store-feedback', ['order_id' => $order->id, 'rating' => 5])->assertCreated();
        $storeRating = RateFeedback::query()->forceCreate(['customer_id' => $customer->id, 'rate' => 3, 'feedback' => 'Slow reply.', 'status' => 'pending']);

        $analyser = new FakeReviewEmotionAnalyser(['sadness' => 0.7]);
        $this->app->instance(ReviewEmotionAnalyser::class, $analyser);
        $this->artisan('reviews:analyse-pending')
            ->expectsOutputToContain('Queued 2 reviews for emotion analysis.')
            ->assertExitCode(0);

        $this->assertEqualsCanonicalizing(['Faint engraving.', 'Slow reply.'], $analyser->texts);
        $this->assertSame('analysed', $storeRating->fresh()->analysis_status);
        $this->assertSame(['analysed'], RateFeedbackProduct::query()->pluck('analysis_status')->all());

        // Nothing is left to queue, and analysed reviews are not sent again.
        $this->artisan('reviews:analyse-pending')->expectsOutputToContain('Queued 0 reviews')->assertExitCode(0);
        $this->assertCount(2, $analyser->texts);
    }

    public function test_the_command_says_when_no_model_answers_yet(): void
    {
        [, , $customer] = $this->receivedProduct();
        RateFeedback::query()->forceCreate(['customer_id' => $customer->id, 'rate' => 3, 'feedback' => 'Slow reply.', 'status' => 'pending']);

        $this->artisan('reviews:analyse-pending')
            ->expectsOutputToContain('No review emotion model answers yet')
            ->assertExitCode(0);
        $this->assertSame('pending', RateFeedback::query()->sole()->analysis_status);
    }

    public function test_the_follow_up_emotions_are_server_configuration(): void
    {
        config(['review_analysis.follow_up' => ['anger', 'fear']]);
        $this->signInPortal($this->createAdmin());

        $emotions = collect($this->getJson('/api/admin/reviews')->assertOk()->json('data.analysis.emotions'));

        $this->assertSame(['anger', 'fear'], $emotions->where('follow_up', true)->pluck('key')->values()->all());
    }

    public function test_a_decision_answer_keeps_the_review_analysis_so_the_screen_does_not_lose_it(): void
    {
        $this->app->instance(ReviewEmotionAnalyser::class, new FakeReviewEmotionAnalyser(['anger' => 0.66]));
        [$product, $user] = $this->receivedProduct();
        $this->signInPortal($user);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 1, 'text' => 'Rude courier.'])->assertCreated();
        $review = RateFeedbackProduct::query()->sole();

        $this->signInPortal($this->createOnlineManager());
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/status", ['status' => 'published'])
            ->assertOk()
            ->assertJsonPath('data.review.analysis.status', 'analysed')
            ->assertJsonPath('data.review.analysis.emotions.0.key', 'anger');
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/public-reply", ['text' => 'Sorry, we are on it.'])
            ->assertOk()
            ->assertJsonPath('data.review.analysis.status', 'analysed');
    }

    /**
     * @return array{0: Product, 1: User, 2: Customer}
     */
    private function receivedProduct(): array
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Copper Tray', 80, 65, 5, 'Traditional Gifts');
        [$user, $customer] = $this->createCustomer('reviewer@example.com');
        $this->receivedOrder($customer, $product);

        return [$product, $user, $customer];
    }

    private function receivedOrder(Customer $customer, ?Product $product = null): Cart
    {
        $cart = Cart::query()->forceCreate([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'order_number' => 'DA-'.fake()->unique()->numerify('#####'),
            'total_price_before_coupon' => 65,
            'total_price_after_coupon' => 65,
        ]);
        if ($product) {
            ProductCart::query()->create(['cart_id' => $cart->id, 'count' => 1, 'sum_price' => 65, 'product_id' => $product->id]);
        }

        return $cart;
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Reviewer',
            'email' => 'online-reviewer@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}
