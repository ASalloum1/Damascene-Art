<?php

namespace Tests\Feature\reviews;

use App\Mail\ReviewReplyMail;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ReviewRoleAccessTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_branch_managers_cannot_read_or_change_customer_reviews(): void
    {
        [$manager] = $this->createStoreManagerWithStore();
        [, $customer] = $this->createCustomer();
        $review = RateFeedback::query()->create([
            'customer_id' => $customer->id,
            'feedback' => 'A thoughtful review',
            'rate' => 2,
            'status' => 'pending',
        ]);

        $this->signInPortal($manager);

        $this->getJson('/api/store-manager/reviews')->assertNotFound();
        $this->postJson('/api/store-manager/reviews/customer/'.$review->id.'/status', [
            'status' => 'rejected',
        ])->assertNotFound();

        $this->assertSame('pending', $review->fresh()->status);
    }

    public function test_online_manager_can_review_and_reply_while_admin_can_intervene(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        [, $customer] = $this->createCustomer('reviewed-customer@example.com');
        $review = RateFeedback::query()->create([
            'customer_id' => $customer->id,
            'feedback' => 'A thoughtful review',
            'rate' => 2,
            'status' => 'pending',
        ]);
        $product = $this->createProduct($store, 'Rated brass tray');
        $productReview = RateFeedbackProduct::query()->create([
            'customer_id' => $customer->id,
            'product_id' => $product->id,
            'feedback' => 'Carefully finished and sturdy.',
            'rate' => 5,
            'status' => 'pending',
        ]);
        $onlineManager = $this->createOnlineManager();
        $admin = $this->createAdmin('central@example.com');

        $this->signInPortal($onlineManager);

        $this->getJson('/api/online-manager/reviews')
            ->assertOk()
            ->assertJsonFragment([
                'id' => $review->id,
                'source' => 'customer',
                'email' => 'reviewed-customer@example.com',
            ])
            ->assertJsonFragment([
                'id' => $productReview->id,
                'source' => 'product',
                'email' => 'reviewed-customer@example.com',
            ]);

        $this->postJson('/api/online-manager/reviews/customer/'.$review->id.'/status', [
            'status' => 'rejected',
            'reason' => 'off_topic',
        ])->assertOk()->assertJsonPath('data.review.status', 'rejected');

        Mail::fake();
        // The body's minimum is the email_reply_min the review list sends (10 characters).
        $this->postJson('/api/online-manager/reviews/customer/'.$review->id.'/reply', [
            'subject' => 'شكراً لملاحظتك',
            'message' => 'شكراً لك.',
        ])->assertUnprocessable()->assertJsonValidationErrors('message');
        Mail::assertNothingOutgoing();
        $this->postJson('/api/online-manager/reviews/customer/'.$review->id.'/reply', [
            'subject' => 'شكراً لملاحظتك',
            'message' => 'نقدّر مشاركتك ونعمل على تحسين تجربتك.',
        ])->assertOk()->assertJsonPath('data.sent', true);

        Mail::assertQueued(ReviewReplyMail::class, fn ($mail) => $mail->hasTo('reviewed-customer@example.com')
            && $mail->envelope()->subject === 'شكراً لملاحظتك'
        );

        $this->postJson('/api/online-manager/reviews/product/'.$productReview->id.'/status', [
            'status' => 'published',
        ])->assertOk()->assertJsonPath('data.review.status', 'published');
        $this->postJson('/api/online-manager/reviews/product/'.$productReview->id.'/reply', [
            'subject' => 'شكراً على تقييم المنتج',
            'message' => 'سعدنا بأن القطعة نالت إعجابك.',
        ])->assertOk()->assertJsonPath('data.sent', true);
        Mail::assertQueued(ReviewReplyMail::class, 2);
        $this->postJson('/api/online-manager/reviews/unknown/'.$productReview->id.'/status', [
            'status' => 'rejected',
            'reason' => 'abuse',
        ])->assertNotFound();
        $this->assertSame('published', $productReview->fresh()->status);

        $this->signInPortal($admin);
        $this->postJson('/api/admin/reviews/customer/'.$review->id.'/status', [
            'status' => 'published',
        ])->assertOk()->assertJsonPath('data.review.status', 'published');
        $this->postJson('/api/admin/reviews/product/'.$productReview->id.'/status', [
            'status' => 'rejected',
            'reason' => 'abuse',
        ])->assertOk()->assertJsonPath('data.review.status', 'rejected');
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
        $profile = StoreManager::query()->create([
            'user_id' => $user->id,
            'status' => 'active',
        ]);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }
}
