<?php

namespace Tests\Feature\Messaging;

use App\Models\Cart;
use App\Models\Conversation;
use App\Models\ConversationMessage;
use App\Models\Customer;
use App\Models\CustomerReturnRequest;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\SpecialOrder;
use App\Models\User;
use App\Support\ApiPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** The list of support conversations as the staff read it (#404): what is new in it, and what each one is about. */
class StaffSupportInboxListTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private function talk(User $customer, ?string $linkedType = null, ?int $linkedId = null): Conversation
    {
        $talk = Conversation::query()->create([
            'kind' => 'customer_support', 'status' => 'open', 'subject' => 'Question', 'created_by_user_id' => $customer->id,
            'customer_user_id' => $customer->id, 'linked_type' => $linkedType, 'linked_id' => $linkedId, 'last_message_at' => now(),
        ]);
        $this->says($talk, $customer);

        return $talk;
    }

    private function says(Conversation $talk, User $sender): ConversationMessage
    {
        return ConversationMessage::query()->create(['conversation_id' => $talk->id, 'sender_user_id' => $sender->id, 'body' => 'Hello', 'created_at' => now()]);
    }

    public function test_only_the_customers_words_are_new_for_the_staff_and_a_colleagues_answer_is_not(): void
    {
        [$customer, $profile] = $this->createCustomer('inbox-list@example.com');
        $admin = $this->createAdmin();
        $colleague = $this->createAdmin('colleague@example.com');
        $order = SpecialOrder::query()->create(['customer_id' => $profile->id, 'type' => SpecialOrder::TYPE_CUSTOM, 'pudget' => 300, 'status' => 'new']);
        $talk = $this->talk($customer, 'special_order', $order->id);
        $quiet = $this->talk($customer);

        $this->signInPortal($admin);
        $read = $this->postJson("/api/staff/support-conversations/{$talk->id}/read")->assertOk();
        $this->assertSame([0, 1], [$read->json('data.unread_count'), $read->json('data.total_unread_count')]);

        $this->says($talk, $colleague);
        $unread = fn (): array => collect($this->getJson('/api/staff/support-conversations')->assertOk()->json('data.conversations'))->pluck('unread_count', 'id')->all();
        $this->assertEquals([$talk->id => 0, $quiet->id => 1], $unread());
        // The board of requests says «ردّ العميل» for the same number.
        $this->assertSame(0, $this->getJson('/api/admin/special-requests')->assertOk()->json('data.requests.0.support_conversation.unread'));

        $this->says($talk, $customer);
        $this->says($talk, $customer);
        $this->assertEquals([$talk->id => 2, $quiet->id => 1], $unread());
        $this->assertSame(3, $this->getJson('/api/staff/support-conversations')->json('data.total_unread_count'));
        $this->assertSame(2, $this->getJson('/api/admin/special-requests')->json('data.requests.0.support_conversation.unread'));
        $this->assertSame(2, $this->getJson("/api/staff/support-conversations/{$talk->id}")->json('data.conversation.unread_count'));
    }

    public function test_every_conversation_says_what_it_is_about_and_a_longer_list_asks_the_database_no_more(): void
    {
        [$customer, $profile] = $this->createCustomer('inbox-records@example.com');
        $about = $this->records($profile);
        foreach ($about as $type => [$id]) {
            $this->talk($customer, $type, $id);
        }
        $gone = $this->talk($customer, 'return_request', 999);
        $none = $this->talk($customer);

        $this->signInPortal($this->createAdmin());
        $count = function (): array {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $talks = $this->getJson('/api/staff/support-conversations')->assertOk()->json('data.conversations');

            return [count(DB::getQueryLog()), collect($talks)->keyBy('id')->map(fn (array $talk) => $talk['linked_record'])];
        };
        [$queries, $records] = $count();
        foreach ($about as $type => [$id, $reference]) {
            $this->assertSame($reference, $records->where('type', $type)->firstWhere('id', $id)['reference'] ?? null, $type);
        }
        $this->assertSame('wholesale', $records->firstWhere('type', 'special_order')['order_type']);
        $this->assertSame('RET-999', $records[$gone->id]['reference']);
        $this->assertNull($records[$none->id]);

        for ($more = 0; $more < 5; $more++) {
            foreach ($about as $type => [$id]) {
                $this->talk($customer, $type, $id);
            }
        }
        $this->assertSame($queries, $count()[0]);
    }

    /** @return array<string, array{int, string}> one record of each type, with the words that name it */
    private function records(Customer $customer): array
    {
        $order = Cart::query()->create(['customer_id' => $customer->id, 'status' => 'completed', 'total_price_before_coupon' => 10, 'total_price_after_coupon' => 10, 'placed_at' => now()]);
        $return = CustomerReturnRequest::query()->create([
            'customer_id' => $customer->id, 'cart_id' => $order->id, 'reference_code' => 'RET-0042', 'status' => 'submitted', 'submitted_at' => now(),
        ]);
        $wholesale = SpecialOrder::query()->create(['customer_id' => $customer->id, 'type' => SpecialOrder::TYPE_WHOLESALE, 'pudget' => 300, 'status' => 'new']);
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $review = RateFeedbackProduct::query()->create(['customer_id' => $customer->id, 'product_id' => $product->id, 'rate' => 5]);
        $rating = RateFeedback::query()->create(['customer_id' => $customer->id, 'rate' => 5]);

        return [
            'order' => [$order->id, ApiPresenter::orderNumber($order->fresh())],
            'return_request' => [$return->id, 'RET-0042'],
            'special_order' => [$wholesale->id, '#'.$wholesale->id],
            'product_review' => [$review->id, $product->name],
            'store_rating' => [$rating->id, '#'.$rating->id],
        ];
    }
}
