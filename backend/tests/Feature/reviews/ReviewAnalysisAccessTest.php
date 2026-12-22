<?php

namespace Tests\Feature\reviews;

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
use Illuminate\Testing\TestResponse;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Fakes\FakeReviewEmotionAnalyser;
use Tests\TestCase;

/**
 * Who sees review emotion analysis (decision #94, ADR 0033): the Admin and the
 * online manager. The physical store manager is refused, and no customer-facing
 * review response carries an analysis field.
 */
class ReviewAnalysisAccessTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_the_admin_and_the_online_manager_get_the_analysis(): void
    {
        [$productReview, $storeRating] = $this->analysedReviews();

        foreach (['/api/admin/reviews' => $this->createAdmin(), '/api/online-manager/reviews' => $this->createOnlineManager()] as $route => $staff) {
            $this->signInPortal($staff);
            $response = $this->getJson($route)->assertOk()->assertJsonPath('data.analysis.service', 'available');
            $reviews = collect($response->json('data.reviews'))->keyBy(fn (array $review): string => $review['source'].':'.$review['id']);
            $this->assertSame('anger', $reviews['product:'.$productReview->id]['analysis']['emotions'][0]['key'], $route);
            $this->assertSame('sadness', $reviews['customer:'.$storeRating->id]['analysis']['emotions'][0]['key'], $route);
        }
    }

    public function test_the_physical_store_manager_is_refused_the_analysis(): void
    {
        [$productReview] = $this->analysedReviews();
        [$manager] = $this->createStoreManagerWithStore('branch@example.com');
        $this->signInPortal($manager);

        foreach (['/api/admin/reviews', '/api/online-manager/reviews'] as $route) {
            $this->getJson($route)->assertForbidden()->assertJsonMissingPath('data');
            $this->postJson("{$route}/product/{$productReview->id}/status", ['status' => 'published'])->assertForbidden();
        }
        // The branch manager has no review routes of their own (ADR 0031).
        $this->getJson('/api/store-manager/reviews')->assertNotFound();
    }

    public function test_no_customer_facing_review_response_carries_analysis(): void
    {
        [$productReview, $storeRating, $product, $user, $customer] = $this->analysedReviews();
        $productReview->forceFill(['status' => 'published'])->save();
        $storeRating->forceFill(['status' => 'published'])->save();
        $newOrder = $this->receivedOrder($customer);

        // Public: the product page's reviews and the home page's testimonials.
        $this->assertNoAnalysis($this->getJson("/api/customers/products/{$product->id}/reviews")->assertOk(), 'Copper tray dented.');
        $this->assertNoAnalysis($this->getJson('/api/customers/store-feedback/highlights')->assertOk(), 'Nobody answered for a week.');

        // The customer's own reviews, as read and as sent.
        $this->signInPortal($user);
        $this->assertNoAnalysis($this->getJson('/api/customers/reviews/mine')->assertOk(), 'Copper tray dented.');
        $this->assertNoAnalysis($this->getJson("/api/customers/products/{$product->id}/reviews/mine")->assertOk(), 'Copper tray dented.');
        $this->assertNoAnalysis($this->getJson('/api/customers/store-feedback/pending')->assertOk());
        $this->assertNoAnalysis($this->getJson('/api/customers/orders')->assertOk());
        $this->assertNoAnalysis($this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 1, 'text' => 'Still dented.'])->assertOk(), 'Still dented.');
        $this->assertNoAnalysis($this->postJson('/api/customers/store-feedback', ['order_id' => $newOrder->id, 'rating' => 2, 'text' => 'Late again.'])->assertCreated(), 'Late again.');

        // A customer session reaches no staff review list.
        $this->getJson('/api/admin/reviews')->assertUnauthorized();
        $this->getJson('/api/online-manager/reviews')->assertUnauthorized();
    }

    private function assertNoAnalysis(TestResponse $response, ?string $mustContain = null): void
    {
        if ($mustContain !== null) {
            $response->assertSee($mustContain, false);
        }
        $keys = [];
        $walk = function (mixed $value) use (&$walk, &$keys): void {
            if (! is_array($value)) {
                return;
            }
            foreach ($value as $key => $child) {
                $keys[] = (string) $key;
                $walk($child);
            }
        };
        $walk($response->json());

        $leaked = array_values(array_filter(array_unique($keys), fn (string $key): bool => (bool) preg_match('/analys|emotion|follow_up/i', $key)));
        $this->assertSame([], $leaked, 'Customers never see emotion analysis.');
        $response->assertDontSee('fake-emotion-model', false);
    }

    /**
     * @return array{0: RateFeedbackProduct, 1: RateFeedback, 2: Product, 3: User, 4: Customer}
     */
    private function analysedReviews(): array
    {
        $this->app->instance(ReviewEmotionAnalyser::class, new FakeReviewEmotionAnalyser(
            fn (string $text): array => str_contains($text, 'week') ? ['sadness' => 0.74] : ['anger' => 0.88],
        ));
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store, 'Copper Tray', 80, 65, 5, 'Traditional Gifts');
        [$user, $customer] = $this->createCustomer('reviewer@example.com');
        $order = $this->receivedOrder($customer, $product);

        $this->signInPortal($user);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 1, 'text' => 'Copper tray dented.'])->assertCreated();
        $this->postJson('/api/customers/store-feedback', ['order_id' => $order->id, 'rating' => 2, 'text' => 'Nobody answered for a week.'])->assertCreated();
        $this->app['auth']->forgetGuards();

        return [RateFeedbackProduct::query()->sole(), RateFeedback::query()->sole(), $product, $user, $customer];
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
