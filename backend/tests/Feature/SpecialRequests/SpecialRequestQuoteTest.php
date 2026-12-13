<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\Conversation;
use App\Models\ConversationMessage;
use App\Models\SpecialOrder;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #245, prototype round 4: «أرسل السعر للزبون» sends the price to the customer in the
 * request's site conversation (started when there is none) and moves the request to
 * «بانتظار موافقة الزبون». The quoted price is kept apart from the agreed price.
 */
class SpecialRequestQuoteTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private User $admin;

    private User $customerUser;

    private int $customerId;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->admin = $this->createAdmin();
        [$this->customerUser, $customer] = $this->createCustomer('quote-customer@example.com');
        $this->customerId = $customer->id;
        $this->signInPortal($this->admin);
    }

    private function order(string $status = 'in_progress', array $fields = []): SpecialOrder
    {
        return SpecialOrder::query()->create($fields + [
            'customer_id' => $this->customerId,
            'pudget' => 300,
            'description' => 'Inlaid box',
            'status' => $status,
            'is_read' => false,
        ]);
    }

    /** @return array<int, string> the customer's view of the conversation's messages */
    private function customerSees(int $conversationId): array
    {
        $this->signInPortal($this->customerUser);
        $messages = $this->getJson("/api/customers/support-conversations/{$conversationId}")->assertOk()->json('data.messages');
        $this->signInPortal($this->admin);

        return array_column($messages, 'body');
    }

    public function test_sending_the_price_starts_the_conversation_and_awaits_the_customer(): void
    {
        $order = $this->order();

        $response = $this->postJson("/api/admin/special-requests/{$order->id}/quote", [
            'price' => 450,
            'message' => 'السعر لطلبك: 450 $.',
        ])->assertOk()
            ->assertJsonPath('data.request.status', 'awaiting_customer')
            ->assertJsonPath('data.request.unread', false)
            ->assertJsonPath('data.request.quote.price', 450)
            ->assertJsonPath('data.request.quote.by', 'Admin User')
            ->assertJsonPath('data.request.agreed_price', null)
            ->assertJsonPath('data.request.decision', null);

        $conversationId = (int) $response->json('data.request.support_conversation.id');
        $this->assertGreaterThan(0, $conversationId);
        $this->assertNotNull($response->json('data.request.quote.at'));
        $this->assertSame(['السعر لطلبك: 450 $.'], $this->customerSees($conversationId));
        $this->assertDatabaseHas('conversations', [
            'id' => $conversationId,
            'linked_type' => 'special_order',
            'linked_id' => $order->id,
            'customer_user_id' => $this->customerUser->id,
        ]);
    }

    public function test_the_price_goes_into_the_open_conversation_when_there_is_one(): void
    {
        $order = $this->order();
        $existing = (int) $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $this->customerUser->id,
            'linked_type' => 'special_order',
            'linked_id' => $order->id,
            'body' => 'Which size?',
        ])->assertCreated()->json('data.conversation.id');

        $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 320.5])
            ->assertOk()
            ->assertJsonPath('data.request.support_conversation.id', $existing)
            ->assertJsonPath('data.request.quote.price', 320.5)
            ->assertJsonPath('data.request.status', 'awaiting_customer');

        $this->assertSame(1, Conversation::query()->where('linked_id', $order->id)->count());
        $bodies = $this->customerSees($existing);
        $this->assertCount(2, $bodies);
        // Without a message the server writes one that carries the price, in 0-9 digits.
        $this->assertStringContainsString('320.50 $', $bodies[1]);
        $this->assertStringContainsString("#{$order->id}", $bodies[1]);
    }

    /** docs/api.md: «لطلبك», with no tatweel, in the sentence the server writes. */
    public function test_the_default_message_reads_exactly_as_documented(): void
    {
        $custom = $this->order();
        $this->postJson("/api/admin/special-requests/{$custom->id}/quote", ['price' => 450])->assertOk();
        $wholesale = $this->order('in_progress', ['type' => SpecialOrder::TYPE_WHOLESALE]);
        $this->postJson("/api/admin/special-requests/{$wholesale->id}/quote", ['price' => 1250.5])->assertOk();

        $this->assertSame([
            "السعر المقترح لطلبك المخصص #{$custom->id}: 450 $. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.",
            "السعر المقترح لطلب الجملة #{$wholesale->id}: 1,250.50 $. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.",
        ], ConversationMessage::query()->orderBy('id')->pluck('body')->all());
    }

    public function test_a_closed_conversation_gets_a_new_one_for_the_price(): void
    {
        $order = $this->order();
        $closed = Conversation::query()->create([
            'kind' => 'customer_support',
            'status' => 'closed',
            'created_by_user_id' => $this->customerUser->id,
            'customer_user_id' => $this->customerUser->id,
            'subject' => 'Old talk',
            'linked_type' => 'special_order',
            'linked_id' => $order->id,
            'last_message_at' => now()->subDay(),
        ]);

        $response = $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 200])->assertOk();

        $this->assertNotSame($closed->id, $response->json('data.request.support_conversation.id'));
        $this->assertSame('open', $response->json('data.request.support_conversation.status'));
    }

    public function test_every_follow_up_stage_can_send_a_price_and_a_new_price_replaces_it(): void
    {
        foreach (['new', 'in_progress', 'replied', 'awaiting_quote'] as $status) {
            $order = $this->order($status);
            $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 100])
                ->assertOk()
                ->assertJsonPath('data.request.status', 'awaiting_customer');
        }

        $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 90])
            ->assertOk()
            ->assertJsonPath('data.request.quote.price', 90)
            ->assertJsonPath('data.request.status', 'awaiting_customer');
    }

    public function test_a_decided_request_takes_no_price_and_nothing_is_sent(): void
    {
        foreach (['processing', 'rejected', 'closed', 'completed'] as $status) {
            $order = $this->order($status);
            $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 100])
                ->assertStatus(409)
                ->assertJsonPath('code', 'request_decided');
            $this->assertNull($order->fresh()->quoted_price);
        }
        $this->assertSame(0, ConversationMessage::query()->count());
    }

    public function test_a_conversation_closed_meanwhile_answers_409_and_keeps_the_stage(): void
    {
        $order = $this->order();
        $existing = (int) $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $this->customerUser->id,
            'linked_type' => 'special_order',
            'linked_id' => $order->id,
            'body' => 'Which size?',
        ])->assertCreated()->json('data.conversation.id');
        $stageBefore = $order->fresh()->status;

        // Another admin closes the conversation between the quote's lookup and its locked send.
        $closedOnce = false;
        Conversation::retrieved(function (Conversation $conversation) use ($existing, &$closedOnce): void {
            if (! $closedOnce && $conversation->id === $existing) {
                $closedOnce = true;
                DB::table('conversations')->where('id', $existing)->update(['status' => 'closed']);
            }
        });

        $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 100])
            ->assertStatus(409)
            ->assertJsonPath('message', 'Reopen the conversation before sending a reply.');
        $this->assertSame($stageBefore, $order->fresh()->status);
        $this->assertNull($order->fresh()->quoted_price);
    }

    public function test_a_request_without_a_customer_account_answers_422(): void
    {
        $order = $this->order();
        // The schema forbids an orphan; deferring the check inside the test's rolled-back
        // transaction stands in for a customer row that went missing.
        DB::statement('PRAGMA defer_foreign_keys = ON');
        DB::table('special_orders')->where('id', $order->id)->update(['customer_id' => 999999]);

        $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 100])
            ->assertStatus(422)
            ->assertJsonPath('message', 'This request has no customer account to message.');
        $this->assertSame(0, ConversationMessage::query()->count());
    }

    public function test_an_inactive_customer_answers_422_and_nothing_is_sent(): void
    {
        $order = $this->order();
        $this->customerUser->forceFill(['status' => 'suspended'])->save();

        $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 100])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Selected customer is not an active registered customer.');
        $this->assertSame('in_progress', $order->fresh()->status);
        $this->assertSame(0, ConversationMessage::query()->count());
    }

    public function test_the_price_is_required_above_zero_with_two_decimals(): void
    {
        $order = $this->order();
        foreach ([[], ['price' => 0], ['price' => -5], ['price' => 'abc'], ['price' => 10.555]] as $body) {
            $this->postJson("/api/admin/special-requests/{$order->id}/quote", $body)
                ->assertUnprocessable()
                ->assertJsonValidationErrors('price');
        }
        $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 10, 'message' => str_repeat('a', 5001)])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('message');
        $this->assertSame('in_progress', $order->fresh()->status);
        $this->assertSame(0, ConversationMessage::query()->count());
    }

    public function test_the_customer_never_sees_the_quote_field(): void
    {
        $order = $this->order();
        $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 450])->assertOk();

        $this->signInPortal($this->customerUser);
        $this->getJson("/api/customers/special-orders/{$order->id}")
            ->assertOk()
            ->assertJsonPath('data.special_order.customer_status', 'pending')
            ->assertJsonMissingPath('data.special_order.quote');
    }

    public function test_only_the_admin_sends_a_price(): void
    {
        $order = $this->order();
        [$branchManager] = $this->createStoreManagerWithStore('branch-quote@example.com');
        $this->signInPortal($branchManager);
        $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 100])->assertForbidden();

        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        auth()->forgetGuards();
        $this->postJson("/api/admin/special-requests/{$order->id}/quote", ['price' => 100])->assertUnauthorized();
        $this->assertNull($order->fresh()->quoted_price);
    }
}
