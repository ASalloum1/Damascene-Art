<?php

namespace Tests\Feature\reviews;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\reviews\ReviewEmotionAnalyser;
use Illuminate\Foundation\Testing\RefreshDatabase;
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
