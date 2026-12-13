<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\SpecialOrder;
use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\Events\TransactionBeginning;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #245, prototype round 4: the follow-up stages before the decision move by themselves,
 * so the board has no stage picker. Each rule moves a request forward only.
 */
class AutomaticFollowUpStagesTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private User $admin;

    private ?int $customerId = null;

    private ?User $customerUser = null;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->admin = $this->createAdmin();
        $this->signInPortal($this->admin);
    }

    private function order(string $status, bool $read = false): SpecialOrder
    {
        if ($this->customerId === null) {
            [$this->customerUser, $customer] = $this->createCustomer('auto-stage-customer@example.com');
            $this->customerId = $customer->id;
        }

        return SpecialOrder::query()->create([
            'customer_id' => $this->customerId,
            'pudget' => 300,
            'description' => 'Inlaid box',
            'status' => $status,
            'is_read' => $read,
        ]);
    }

    public function test_opening_a_new_request_moves_it_to_in_progress(): void
    {
        $order = $this->order('new');

        $this->patchJson("/api/admin/special-requests/{$order->id}/read", ['read' => true])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'in_progress')
            ->assertJsonPath('data.request.unread', false);
    }

    public function test_opening_a_request_past_new_keeps_its_stage(): void
    {
        foreach (['in_progress', 'replied', 'awaiting_quote', 'awaiting_customer', 'processing'] as $status) {
            $order = $this->order($status);

            $this->patchJson("/api/admin/special-requests/{$order->id}/read", ['read' => true])
                ->assertOk()
                ->assertJsonPath('data.request.status', $status);
        }
    }

    public function test_marking_a_new_request_unread_keeps_it_new(): void
    {
        $order = $this->order('new', read: true);

        $this->patchJson("/api/admin/special-requests/{$order->id}/read", ['read' => false])
            ->assertOk()
            ->assertJsonPath('data.request.status', 'new')
            ->assertJsonPath('data.request.unread', true);
    }

    /** The admin starts the request's conversation with a message; returns its id. */
    private function adminStartsConversation(SpecialOrder $order): int
    {
        $this->signInPortal($this->admin);

        return (int) $this->postJson('/api/staff/support-conversations', [
            'customer_user_id' => $this->customerUser->id,
            'linked_type' => 'special_order',
            'linked_id' => $order->id,
            'body' => 'Which size do you need?',
        ])->assertCreated()->json('data.conversation.id');
    }

    private function adminWrites(int $conversationId): void
    {
        $this->signInPortal($this->admin);
        $this->postJson("/api/staff/support-conversations/{$conversationId}/messages", ['body' => 'Noted.'])->assertCreated();
    }

    private function customerWrites(int $conversationId): void
    {
        $this->signInPortal($this->customerUser);
        $this->postJson("/api/customers/support-conversations/{$conversationId}/messages", ['body' => '80 by 50 cm.'])->assertCreated();
    }

    private function statusOf(SpecialOrder $order): string
    {
        return (string) $order->fresh()->status;
    }

    public function test_an_admin_message_in_the_request_conversation_marks_it_replied(): void
    {
        foreach (['new', 'in_progress'] as $status) {
            $order = $this->order($status);
            $conversation = $this->adminStartsConversation($order);
            $this->assertSame('replied', $this->statusOf($order), "starting the conversation on {$status}");

            SpecialOrder::query()->whereKey($order->id)->update(['status' => $status]);
            $this->adminWrites($conversation);
            $this->assertSame('replied', $this->statusOf($order), "a reply on {$status}");
        }
    }

    public function test_an_admin_message_never_moves_a_request_back(): void
    {
        foreach (['awaiting_quote', 'awaiting_customer', 'processing', 'rejected'] as $status) {
            $order = $this->order($status);
            $this->adminStartsConversation($order);

            $this->assertSame($status, $this->statusOf($order));
        }
    }

    public function test_the_customer_answering_a_reply_moves_the_request_to_awaiting_quote(): void
    {
        $order = $this->order('in_progress');
        $conversation = $this->adminStartsConversation($order);

        $this->customerWrites($conversation);

        $this->assertSame('awaiting_quote', $this->statusOf($order));
    }

    public function test_a_customer_message_elsewhere_keeps_the_stage(): void
    {
        foreach (['new', 'in_progress', 'awaiting_customer', 'processing'] as $status) {
            $order = $this->order('in_progress');
            $conversation = $this->adminStartsConversation($order);
            SpecialOrder::query()->whereKey($order->id)->update(['status' => $status]);

            $this->customerWrites($conversation);

            $this->assertSame($status, $this->statusOf($order), "a customer message on {$status}");
        }
    }

    public function test_the_customer_linking_a_new_conversation_to_a_replied_request_moves_it_to_awaiting_quote(): void
    {
        $order = $this->order('replied');
        $this->signInPortal($this->customerUser);

        $this->postJson('/api/customers/support-conversations', [
            'subject' => 'My request',
            'body' => 'Here are the sizes.',
            'linked_type' => 'special_order',
            'linked_id' => $order->id,
        ])->assertCreated();

        $this->assertSame('awaiting_quote', $this->statusOf($order));
    }

    /**
     * The tables the message's own transaction reads before it writes the message: the first
     * table each select names, from the last transaction begun before the insert.
     *
     * @return array<int, string>
     */
    private function tablesReadBeforeTheMessage(callable $send): array
    {
        $tables = [];
        $done = false;
        Event::listen(TransactionBeginning::class, function () use (&$tables, &$done): void {
            if (! $done) {
                $tables = [];
            }
        });
        Event::listen(QueryExecuted::class, function (QueryExecuted $query) use (&$tables, &$done): void {
            if ($done) {
                return;
            }
            if (str_starts_with($query->sql, 'insert into "conversation_messages"')) {
                $done = true;
            } elseif (preg_match('/^select .*? from "(special_orders|conversations)"/', $query->sql, $match)) {
                $tables[] = $match[1];
            }
        });
        $send();

        return $tables;
    }

    /**
     * The quote locks the request, then its conversation. A reply must take the same two locks
     * in the same order, or a reply and a quote at once can deadlock on PostgreSQL.
     */
    public function test_a_reply_locks_the_request_before_its_conversation_and_moves_the_stage(): void
    {
        $order = $this->order('in_progress');
        $conversation = $this->adminStartsConversation($order);
        $this->signInPortal($this->customerUser);

        $customerReads = $this->tablesReadBeforeTheMessage(fn () => $this->postJson(
            "/api/customers/support-conversations/{$conversation}/messages", ['body' => '80 by 50 cm.'],
        )->assertCreated());
        $this->assertSame(['special_orders', 'conversations'], $customerReads);
        $this->assertSame('awaiting_quote', $this->statusOf($order));

        $this->signInPortal($this->admin);
        $staffReads = $this->tablesReadBeforeTheMessage(fn () => $this->postJson(
            "/api/staff/support-conversations/{$conversation}/messages", ['body' => 'Noted.'],
        )->assertCreated());
        $this->assertSame(['special_orders', 'conversations'], $staffReads);
    }
}
