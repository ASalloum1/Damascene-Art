<?php

namespace Tests\Feature\reviews;

use App\Models\Conversation;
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
        $list = $this->getJson('/api/online-manager/reviews')->assertOk();
        // The board takes the reply limit and the auto-publish period from here, not from its own copy.
        $list->assertJsonPath('data.rules', [
            'public_reply_max' => 1000,
            'email_reply_min' => 10,
            'conversation_subject_max' => 255,
            'conversation_body_max' => 5000,
            'auto_publish_days' => 7,
        ]);
        $reviews = collect($list->json('data.reviews'))
            ->keyBy(fn (array $review): string => $review['source'].':'.$review['id']);

        $this->assertSame(
            ['published', true, false, now()->subDays(ReviewVisibility::AUTO_PUBLISH_DAYS + 1)->addHours(ReviewVisibility::DECISION_HOURS)->toIso8601String()],
            [$reviews["product:{$waitedAWeek->id}"]['status'], $reviews["product:{$waitedAWeek->id}"]['auto_published'], $reviews["product:{$waitedAWeek->id}"]['overdue'], $reviews["product:{$waitedAWeek->id}"]['decision_due_at']],
        );
        $this->assertSame(['pending', false, true], [$reviews["product:{$overdue->id}"]['status'], $reviews["product:{$overdue->id}"]['auto_published'], $reviews["product:{$overdue->id}"]['overdue']]);
        $this->assertSame(['pending', false], [$reviews["product:{$fresh->id}"]['status'], $reviews["product:{$fresh->id}"]['overdue']]);
        $this->assertSame(['pending', false], [$reviews["product:{$anonymous->id}"]['status'], $reviews["product:{$anonymous->id}"]['auto_published']]);
        // Staff see when a review would publish itself, and nothing for one that never will.
        $this->assertSame(now()->subHour()->addDays(ReviewVisibility::AUTO_PUBLISH_DAYS)->toIso8601String(), $reviews["product:{$fresh->id}"]['auto_publish_at']);
        $this->assertNull($reviews["product:{$anonymous->id}"]['auto_publish_at']);
        $this->assertNull($reviews["customer:{$store->id}"]['auto_publish_at']);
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
            // The log names the role, not the person, as it does for the 7-day rule's `system`.
            ->assertJsonPath('data.events.0.actor', 'customer');
    }

    public function test_hiding_a_review_needs_one_of_the_listed_reasons(): void
    {
        [$product, $customer] = $this->productAndCustomer();
        $review = $this->productReview($product, $customer, 'pending', now()->subHour());

        $this->signInPortal($this->createOnlineManager());
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/status", ['status' => 'rejected'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('reason');
        $this->assertSame('pending', $review->fresh()->status);
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/status", ['status' => 'published'])->assertOk();
    }

    public function test_a_status_outside_the_three_is_refused_so_no_spelling_skips_the_hide_reason(): void
    {
        [$product, $customer] = $this->productAndCustomer();
        $review = $this->productReview($product, $customer, 'pending', now()->subHour());

        $this->signInPortal($this->createOnlineManager());
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/status", ['status' => 'hidden'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('status');
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/status", ['status' => 'مرفوض'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('reason');
        $this->assertSame('pending', $review->fresh()->status);
        $this->assertDatabaseCount('review_moderation_events', 0);
    }

    public function test_a_hidden_review_takes_no_new_public_reply_but_an_earlier_one_can_still_be_removed(): void
    {
        [$product, $customer] = $this->productAndCustomer();
        $review = $this->productReview($product, $customer, 'published', now()->subDay());
        $neverReplied = $this->productReview($product, $customer, 'rejected', now()->subDay());

        $this->signInPortal($this->createOnlineManager());
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/public-reply", ['text' => 'Thank you.'])->assertOk();
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/status", ['status' => 'rejected', 'reason' => 'abuse'])->assertOk();

        // Nobody sees a hidden review, so a reply under it would answer no one (owner, 2026-12-10).
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/public-reply", ['text' => 'Edited.'])->assertUnprocessable();
        $this->postJson("/api/online-manager/reviews/product/{$neverReplied->id}/public-reply", ['text' => 'Hello.'])->assertUnprocessable();
        $this->assertSame('Thank you.', $review->fresh()->public_reply);
        $this->assertNull($neverReplied->fresh()->public_reply);

        $this->deleteJson("/api/online-manager/reviews/product/{$review->id}/public-reply")
            ->assertOk()
            ->assertJsonPath('data.review.public_reply', null);

        $this->postJson("/api/online-manager/reviews/product/{$review->id}/status", ['status' => 'published'])->assertOk();
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/public-reply", ['text' => 'Welcome back.'])
            ->assertOk()
            ->assertJsonPath('data.review.public_reply.text', 'Welcome back.');
    }

    public function test_changing_a_public_reply_is_logged_as_an_update(): void
    {
        [$product, $customer] = $this->productAndCustomer();
        $review = $this->productReview($product, $customer, 'published', now()->subDay());

        $this->signInPortal($this->createOnlineManager());
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/public-reply", ['text' => 'First.'])->assertOk();
        $this->postJson("/api/online-manager/reviews/product/{$review->id}/public-reply", ['text' => 'Second.'])->assertOk();

        $this->assertSame(
            ['reply_added', 'reply_updated'],
            array_column($this->getJson("/api/online-manager/reviews/product/{$review->id}/events")->json('data.events'), 'action'),
        );
    }

    public function test_the_log_shows_when_the_7_day_rule_published_a_review(): void
    {
        $this->freezeSecond();
        [$product, $customer] = $this->productAndCustomer();
        $submittedAt = now()->subDays(ReviewVisibility::AUTO_PUBLISH_DAYS + 2);
        $autoPublished = $this->productReview($product, $customer, 'pending', $submittedAt);
        $stillPending = $this->productReview($product, $customer, 'pending', now()->subDay());

        $this->signInPortal($this->createOnlineManager());
        $this->postJson("/api/online-manager/reviews/product/{$autoPublished->id}/public-reply", ['text' => 'Thanks.'])->assertOk();

        $this->getJson("/api/online-manager/reviews/product/{$autoPublished->id}/events")
            ->assertOk()
            ->assertJsonPath('data.events.0', [
                'action' => 'auto_published',
                'reason' => null,
                'actor' => 'system',
                'at' => $submittedAt->copy()->addDays(ReviewVisibility::AUTO_PUBLISH_DAYS)->toIso8601String(),
            ])
            ->assertJsonPath('data.events.1.action', 'reply_added');
        $this->getJson("/api/online-manager/reviews/product/{$stillPending->id}/events")->assertJsonPath('data.events', []);
    }

    public function test_each_review_names_its_customer_account_and_its_last_edit(): void
    {
        $this->freezeSecond();
        [$product, $customer] = $this->productAndCustomer();
        $review = $this->productReview($product, $customer, 'published', now()->subDays(3));
        $anonymous = RateFeedbackProduct::query()->forceCreate([
            'product_id' => $product->id, 'rate' => 5, 'feedback' => 'Seeded sample.', 'status' => 'pending', 'submitted_at' => now()->subDay(),
        ]);
        $onlineManager = $this->createOnlineManager();

        $this->signInPortal($onlineManager);
        $reviews = collect($this->getJson('/api/online-manager/reviews')->json('data.reviews'))
            ->keyBy(fn (array $row): string => $row['source'].':'.$row['id']);
        $this->assertSame([$customer->user_id, null], [$reviews["product:{$review->id}"]['customer_user_id'], $reviews["product:{$review->id}"]['edited_at']]);
        $this->assertNull($reviews["product:{$anonymous->id}"]['customer_user_id']);

        $this->travel(2)->hours();
        $cart = $customer->carts()->create(['status' => 'completed']);
        $cart->productCarts()->create(['product_id' => $product->id, 'count' => 1, 'sum_price' => 65]);
        $this->signInPortal($customer->user);
        $this->postJson("/api/customers/products/{$product->id}/reviews", ['rating' => 3, 'text' => 'Edited.'])->assertOk();

        $this->signInPortal($onlineManager);
        $reviews = collect($this->getJson('/api/online-manager/reviews')->json('data.reviews'))
            ->keyBy(fn (array $row): string => $row['source'].':'.$row['id']);
        $this->assertSame(now()->toIso8601String(), $reviews["product:{$review->id}"]['edited_at']);
    }

    public function test_reviews_name_no_branch_since_every_review_comes_from_an_online_order(): void
    {
        [$product, $customer] = $this->productAndCustomer();
        $this->productReview($product, $customer, 'published', now()->subDay());
        RateFeedback::query()->create(['customer_id' => $customer->id, 'rate' => 4, 'feedback' => 'Kind staff.', 'status' => 'pending', 'submitted_at' => now()]);

        $this->signInPortal($this->createOnlineManager());
        $rows = $this->getJson('/api/online-manager/reviews')->assertOk()->json('data.reviews');

        $this->assertCount(2, $rows);
        foreach ($rows as $row) {
            $this->assertArrayNotHasKey('store', $row);
        }
    }

    public function test_a_review_without_a_customer_account_sends_no_name_so_each_screen_names_it_in_its_language(): void
    {
        [$product, $customer] = $this->productAndCustomer();
        $review = $this->productReview($product, $customer, 'published', now()->subDays(3));
        $anonymous = RateFeedbackProduct::query()->forceCreate([
            'product_id' => $product->id, 'rate' => 4, 'feedback' => 'Seeded sample.', 'status' => 'pending', 'submitted_at' => now()->subDay(),
        ]);

        $this->signInPortal($this->createOnlineManager());
        $reviews = collect($this->getJson('/api/online-manager/reviews')->json('data.reviews'))
            ->keyBy(fn (array $row): string => $row['source'].':'.$row['id']);

        $this->assertNull($reviews["product:{$anonymous->id}"]['customer']);
        $this->assertSame($product->name, $reviews["product:{$anonymous->id}"]['product']);
        $this->assertSame(trim($customer->user->first_name.' '.$customer->user->last_name), $reviews["product:{$review->id}"]['customer']);
    }

    public function test_staff_start_a_conversation_from_a_review_and_the_review_points_to_it(): void
    {
        [$product, $customer] = $this->productAndCustomer();
        [, $otherCustomer] = $this->createCustomer('other-reviewer@example.com');
        $review = $this->productReview($product, $customer, 'pending', now()->subHour());
        $othersReview = $this->productReview($product, $otherCustomer, 'pending', now()->subHour());
        $storeRating = RateFeedback::query()->forceCreate([
            'customer_id' => $customer->id, 'rate' => 2, 'feedback' => 'Slow delivery.', 'status' => 'pending', 'submitted_at' => now()->subHour(),
        ]);
        $admin = $this->createAdmin('central@example.com');

        $this->signInPortal($this->createOnlineManager());
        $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $customer->user_id,
            'subject' => 'بخصوص تقييمك: Copper Tray',
            'body' => 'Could you tell us more about the scratch?',
            'linked_type' => 'product_review',
            'linked_id' => $review->id,
        ])
            ->assertCreated()
            ->assertJsonPath('data.conversation.linked_record', ['type' => 'product_review', 'id' => $review->id, 'reference' => 'Copper Tray']);
        $conversationId = Conversation::query()->latest('id')->value('id');

        $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $customer->user_id, 'subject' => 'Not theirs', 'body' => 'Hello.',
            'linked_type' => 'product_review', 'linked_id' => $othersReview->id,
        ])->assertForbidden();

        $listed = collect($this->getJson('/api/online-manager/reviews')->json('data.reviews'))
            ->keyBy(fn (array $row): string => $row['source'].':'.$row['id']);
        $this->assertSame($conversationId, $listed["product:{$review->id}"]['support_conversation']['id']);
        $this->assertSame('open', $listed["product:{$review->id}"]['support_conversation']['status']);
        $this->assertNull($listed["product:{$othersReview->id}"]['support_conversation']);
        $this->assertNull($listed["customer:{$storeRating->id}"]['support_conversation']);
        // A store rating names no product; each screen labels it in its own language.
        $this->assertNull($listed["customer:{$storeRating->id}"]['product']);

        $this->signInPortal($admin);
        $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $customer->user_id, 'subject' => 'بخصوص تقييمك للمتجر', 'body' => 'Sorry about the delay.',
            'linked_type' => 'store_rating', 'linked_id' => $storeRating->id,
        ])
            ->assertCreated()
            ->assertJsonPath('data.conversation.linked_record.type', 'store_rating');
        $storeRow = collect($this->getJson('/api/admin/reviews')->json('data.reviews'))
            ->first(fn (array $row): bool => $row['source'] === 'customer' && $row['id'] === $storeRating->id);
        $this->assertNotNull($storeRow['support_conversation']);

        // Customers link their own orders and requests, not reviews.
        $this->signInPortal($customer->user);
        $this->postJson('/api/customers/support-conversations', [
            'subject' => 'About my review', 'body' => 'Hello.', 'linked_type' => 'product_review', 'linked_id' => $review->id,
        ])->assertUnprocessable()->assertJsonValidationErrors('linked_type');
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
