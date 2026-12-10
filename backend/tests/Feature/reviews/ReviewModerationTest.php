<?php

namespace Tests\Feature\reviews;

use App\Models\Customer;
use App\Models\Product;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Support\ReviewVisibility;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ReviewModerationTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_staff_hide_a_review_for_a_listed_reason_and_the_log_keeps_who_when_and_why(): void
    {
        $this->freezeSecond();
        [$product, $customer] = $this->productAndCustomer();
        $review = $this->productReview($product, $customer, 'pending', now()->subHour());
        $otherReview = $this->productReview($product, $customer, 'pending', now()->subHour());
        $storeRating = RateFeedback::query()->forceCreate([
            'id' => $review->id, 'customer_id' => $customer->id, 'rate' => 1, 'feedback' => 'Same id, other kind.', 'status' => 'pending',
        ]);
        $onlineManager = $this->createOnlineManager();
        $admin = $this->createAdmin('central@example.com');

        $this->signInPortal($onlineManager);
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/status", ['status' => 'rejected', 'reason' => 'rude'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('reason');
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/status", ['status' => 'rejected', 'reason' => 'personal_data'])
            ->assertOk()
            ->assertJsonPath('data.review.status', 'rejected')
            ->assertJsonPath('data.review.moderation', [
                'action' => 'hidden',
                'reason' => 'personal_data',
                'by' => 'Online Reviewer',
                'at' => now()->toIso8601String(),
            ]);
        $this->assertSame('Call me on 0999 111 222.', $review->fresh()->feedback, 'Hiding never edits the text.');
        $this->postJson("/api/online-manager/reviews/product/{$otherReview->id}/status", ['status' => 'rejected', 'reason' => 'spam'])->assertOk();
        $this->postJson("/api/online-manager/reviews/customer/{$storeRating->id}/status", ['status' => 'rejected', 'reason' => 'abuse'])->assertOk();
        $this->getJson("/api/customers/products/{$product->id}/reviews")->assertJsonPath('data.summary.count', 0);

        $this->travel(2)->hours();
        $this->signInPortal($admin);
        $this->postJson("/api/admin/reviews/product/{$review->id}/status", ['status' => 'published'])
            ->assertOk()
            ->assertJsonPath('data.review.status', 'published')
            ->assertJsonPath('data.review.moderation.action', 'published')
            ->assertJsonPath('data.review.moderation.reason', null)
            ->assertJsonPath('data.review.moderation.by', 'Admin User');

        $this->getJson("/api/admin/reviews/product/{$review->id}/events")
            ->assertOk()
            ->assertJsonPath('data.events', [
                ['action' => 'hidden', 'reason' => 'personal_data', 'actor' => 'Online Reviewer', 'at' => now()->subHours(2)->toIso8601String()],
                ['action' => 'published', 'reason' => null, 'actor' => 'Admin User', 'at' => now()->toIso8601String()],
            ]);
        $this->getJson('/api/admin/reviews/product/999999/events')->assertNotFound();
        $this->getJson("/api/admin/reviews/unknown/{$review->id}/events")->assertNotFound();
    }

    public function test_the_staff_list_shows_the_status_customers_see_and_the_72_hour_deadline(): void
    {
        $this->freezeSecond();
        [$product, $customer] = $this->productAndCustomer();
        $waitedAWeek = $this->productReview($product, $customer, 'pending', now()->subDays(ReviewVisibility::AUTO_PUBLISH_DAYS + 1));
        $overdue = $this->productReview($product, $customer, 'pending', now()->subHours(ReviewVisibility::DECISION_HOURS + 1));
        // With no customer behind it, nobody can show it came from a received order, so it never publishes itself.
        $anonymous = RateFeedbackProduct::query()->forceCreate([
            'product_id' => $product->id, 'rate' => 5, 'feedback' => 'Seeded sample.', 'status' => 'pending',
            'submitted_at' => now()->subDays(ReviewVisibility::AUTO_PUBLISH_DAYS + 1),
        ]);
        $fresh = $this->productReview($product, $customer, 'pending', now()->subHour());
        $store = RateFeedback::query()->forceCreate([
            'customer_id' => $customer->id, 'rate' => 4, 'feedback' => 'Kind staff.', 'status' => 'pending', 'submitted_at' => now()->subHours(10),
        ]);

        $this->signInPortal($this->createOnlineManager());
        $reviews = collect($this->getJson('/api/online-manager/reviews')->assertOk()->json('data.reviews'))
            ->keyBy(fn (array $review): string => $review['source'].':'.$review['id']);

        $this->assertSame(
            ['published', true, false, now()->subDays(ReviewVisibility::AUTO_PUBLISH_DAYS + 1)->addHours(ReviewVisibility::DECISION_HOURS)->toIso8601String()],
            [$reviews["product:{$waitedAWeek->id}"]['status'], $reviews["product:{$waitedAWeek->id}"]['auto_published'], $reviews["product:{$waitedAWeek->id}"]['overdue'], $reviews["product:{$waitedAWeek->id}"]['decision_due_at']],
        );
        $this->assertSame(['pending', false, true], [$reviews["product:{$overdue->id}"]['status'], $reviews["product:{$overdue->id}"]['auto_published'], $reviews["product:{$overdue->id}"]['overdue']]);
        $this->assertSame(['pending', false], [$reviews["product:{$fresh->id}"]['status'], $reviews["product:{$fresh->id}"]['overdue']]);
        $this->assertSame(['pending', false], [$reviews["product:{$anonymous->id}"]['status'], $reviews["product:{$anonymous->id}"]['auto_published']]);
        $this->assertSame(now()->subHours(10)->toIso8601String(), $reviews["customer:{$store->id}"]['submitted_at']);
        $this->assertNull($reviews["customer:{$store->id}"]['moderation']);
        $this->assertNull($reviews["customer:{$store->id}"]['public_reply']);

        $published = collect($this->getJson('/api/online-manager/reviews?status=published')->json('data.reviews'))->pluck('id');
        $this->assertTrue($published->contains($waitedAWeek->id));
        $this->assertFalse($published->contains($overdue->id));
    }

    public function test_staff_reply_publicly_under_a_review_and_can_remove_the_reply(): void
    {
        $this->freezeSecond();
        [$product, $customer] = $this->productAndCustomer();
        $review = $this->productReview($product, $customer, 'published', now()->subDay());
        $onlineManager = $this->createOnlineManager();
        [$branchManager] = $this->createStoreManagerWithStore('branch@example.com', 'Branch Store');

        $this->signInPortal($branchManager);
        $this->postJson("/api/store-manager/reviews/product/{$review->id}/public-reply", ['text' => 'Thanks.'])->assertNotFound();

        $this->signInPortal($onlineManager);
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/public-reply", ['text' => str_repeat('a', 1001)])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('text');
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/public-reply", ['text' => 'We are sorry, a replacement is on its way.'])
            ->assertOk()
            ->assertJsonPath('data.review.public_reply', [
                'text' => 'We are sorry, a replacement is on its way.',
                'by' => 'Online Reviewer',
                'at' => now()->toIso8601String(),
            ]);
        $this->getJson("/api/customers/products/{$product->id}/reviews")
            ->assertJsonPath('data.reviews.0.reply', ['text' => 'We are sorry, a replacement is on its way.', 'replied_at' => now()->toIso8601String()]);

        $this->deleteJson("/api/online-manager/reviews/product/{$review->id}/public-reply")
            ->assertOk()
            ->assertJsonPath('data.review.public_reply', null);
        $this->getJson("/api/customers/products/{$product->id}/reviews")->assertJsonPath('data.reviews.0.reply', null);
        $this->assertSame(
            ['reply_added', 'reply_removed'],
            array_column($this->getJson("/api/online-manager/reviews/product/{$review->id}/events")->json('data.events'), 'action'),
        );
    }

    public function test_a_customer_edit_appears_in_the_moderation_log(): void
    {
        [$product, $customer] = $this->productAndCustomer();
        $review = $this->productReview($product, $customer, 'published', now()->subDays(3));
        $customer->user->forceFill(['first_name' => 'Lina', 'last_name' => 'Saad'])->save();
        $cart = $customer->carts()->create(['status' => 'completed']);
        $cart->productCarts()->create(['product_id' => $product->id, 'count' => 1, 'sum_price' => 65]);

        $this->signInPortal($customer->user);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 3, 'text' => 'Edited.'])->assertOk();

        $this->signInPortal($this->createOnlineManager());
        $this->getJson("/api/online-manager/reviews/product/{$review->id}/events")
            ->assertJsonPath('data.events.0.action', 'customer_edit')
            ->assertJsonPath('data.events.0.actor', 'Lina Saad');
    }

    /**
     * @return array{0: Product, 1: Customer}
     */
    private function productAndCustomer(): array
    {
        [, , $store] = $this->createStoreManagerWithStore();
        [, $customer] = $this->createCustomer('reviewer@example.com');

        return [$this->createProduct($store, 'Copper Tray', 80, 65, 5, 'Traditional Gifts'), $customer];
    }

    private function productReview(Product $product, Customer $customer, string $status, $submittedAt): RateFeedbackProduct
    {
        return RateFeedbackProduct::query()->forceCreate([
            'product_id' => $product->id,
            'customer_id' => $customer->id,
            'rate' => 2,
            'feedback' => 'Call me on 0999 111 222.',
            'status' => $status,
            'submitted_at' => $submittedAt,
        ]);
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
