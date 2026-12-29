<?php

namespace Tests\Feature\Assistant;

use App\Http\Controllers\ChatbotController;
use App\Models\Cart;
use App\Models\ProductCart;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class AssistantUnavailableTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const REFUSED = ['detail' => ['code' => 'provider_rate_limited', 'message' => 'Google quota credit sk-leak']];

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.chatbot.url' => 'https://chatbot.test', 'services.chatbot.agents' => ['orders', 'person', 'products', 'picture']]);
        Http::preventStrayRequests();
    }

    #[TestWith([false])]
    #[TestWith([true])]
    public function test_a_refusal_after_a_search_discards_the_partial_answer(bool $signedIn): void
    {
        if ($signedIn) {
            $this->signInPortal($this->createCustomer()[0]);
        }
        Http::fakeSequence()
            ->push(['handover' => ['agent' => 'products', 'also' => 'We deliver.']])
            ->push(['tool' => 'search_products', 'arguments' => ['words' => 'box']])
            ->push(self::REFUSED, 429);

        $this->postJson($signedIn ? '/api/customers/chat' : '/api/chat', ['message' => 'Show me boxes', 'session_id' => 's'])
            ->assertStatus(503)
            ->assertExactJson(['message' => ChatbotController::UNAVAILABLE_MESSAGE, 'error_code' => 'assistant_unavailable']);
        Http::assertSentCount(3);
    }

    #[TestWith(['provider_auth', 'assistant_unavailable'])]
    #[TestWith(['provider_empty', 'assistant_retry'])]
    public function test_a_signed_in_customer_gets_the_same_two_kinds_of_failure(string $code, string $expected): void
    {
        $this->signInPortal($this->createCustomer()[0]);
        Http::fakeSequence()->push(['detail' => ['code' => $code, 'message' => 'Google billing']], 502);
        $this->postJson('/api/customers/chat', ['message' => 'Can I see a picture?', 'session_id' => 's'])
            ->assertStatus(503)
            ->assertExactJson(['message' => ChatbotController::UNAVAILABLE_MESSAGE, 'error_code' => $expected]);
    }

    #[TestWith(['orders', 'shipped', 'Where are my orders?'])]
    #[TestWith(['person', 'completed', 'Something arrived broken'])]
    public function test_a_refused_order_choice_keeps_the_rows_and_the_message_to_the_team(string $agent, string $status, string $message): void
    {
        [$user, $customer] = $this->createCustomer();
        $this->signInPortal($user);
        $orders = collect(['Box', 'Tray'])->map(function (string $name, int $days) use ($customer, $status): int {
            $order = Cart::query()->create(['customer_id' => $customer->id, 'status' => $status, 'placed_at' => now()->subDays($days + 3), Cart::STAGE_DATE_COLUMNS[$status] => now()->subDays($days)]);
            ProductCart::query()->create(['cart_id' => $order->id, 'count' => 1, 'product_snapshot' => ['name' => $name]]);

            return $order->id;
        })->all();
        Http::fakeSequence()
            ->push(['handover' => ['agent' => $agent, 'details' => ['topic' => 'damaged']]])
            ->push(self::REFUSED, 429);
        $answer = $this->postJson('/api/customers/chat', ['message' => $message, 'session_id' => 's'])->assertOk();
        Http::assertSentCount(2);
        $this->assertDoesNotMatchRegularExpression('/google|billing|provider|credit|quota|sk-leak/i', $answer->getContent());
        if ($agent === 'orders') {
            $answer->assertJsonPath('orders.*.id', $orders);
        } else {
            $answer->assertJsonPath('person.message', $message)->assertJsonPath('person.order_id', null)->assertJsonPath('person.choice.rows.*.order_id', $orders);
        }
    }

    public function test_a_refused_product_step_can_still_offer_a_person_without_the_failure_sentence(): void
    {
        Http::fakeSequence()->push(['language' => 'en', 'handover' => ['agent' => 'products']])->push(self::REFUSED, 429);
        $message = 'Can I speak to a person about a box?';
        $this->postJson('/api/chat', ['message' => $message, 'session_id' => 's'])->assertOk()
            ->assertJsonPath('person.message', $message)
            ->assertJsonPath('response', trans('assistant.person.guest', [], 'en'));
    }
}
