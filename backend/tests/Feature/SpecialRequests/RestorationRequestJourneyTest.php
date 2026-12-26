<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\SendsRestorations;
use Tests\Fakes\FakeMosaicEngine;
use Tests\TestCase;

/** #415: a restoration request goes the whole way of a custom order, over the API, from the photo to the delivery. */
class RestorationRequestJourneyTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    private FakeMosaicEngine $engine;

    private User $admin;

    private User $customer;

    private string $forAdmin;

    private string $forCustomer;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['queue.default' => 'database']);
        $this->engine = new FakeMosaicEngine;
        Mail::fake();
        $this->admin = $this->createAdmin();
        $this->customer = $this->signedInCustomer();
        $id = $this->post('/api/customers/restoration-requests', ['restoration_id' => $this->inState('ready'), 'note' => 'The corner fell off.'], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.special_order.id');
        $this->forAdmin = "/api/admin/special-requests/{$id}";
        $this->forCustomer = "/api/customers/special-orders/{$id}";
    }

    public function test_from_the_photo_to_the_delivery(): void
    {
        $this->signInPortal($this->admin);
        $this->getJson($this->forAdmin)->assertOk()
            ->assertJsonPath('data.request.status', 'new')->assertJsonPath('data.request.unread', true)
            ->assertJsonPath('data.request.restoration.note', 'The corner fell off.')
            ->assertJsonPath('data.request.customer.name', 'Rama Ali');
        $this->patchJson($this->forAdmin.'/read', ['read' => true])->assertOk()->assertJsonPath('data.request.status', 'in_progress');

        $conversation = $this->postJson($this->forAdmin.'/quote', ['price' => 450])->assertOk()
            ->assertJsonPath('data.request.status', 'awaiting_customer')->json('data.request.support_conversation.id');

        $this->signInPortal($this->customer);
        $this->getJson($this->forCustomer)->assertOk()
            ->assertJsonPath('data.special_order.customer_status', 'pending')->assertJsonPath('data.special_order.agreed_price', null);
        $this->postJson("/api/customers/support-conversations/{$conversation}/messages", ['body' => 'I agree.'])->assertCreated();

        $this->signInPortal($this->admin);
        $this->postJson($this->forAdmin.'/accept', ['price' => 450])->assertOk()
            ->assertJsonPath('data.request.status', 'processing')->assertJsonPath('data.request.agreed_price', 450);
        $this->postJson($this->forAdmin.'/advance', ['status' => 'shipped'])->assertOk()->assertJsonPath('data.request.status', 'shipped');
        $this->postJson($this->forAdmin.'/advance', ['status' => 'completed', 'amount' => 450])->assertOk()->assertJsonPath('data.request.status', 'completed');

        $log = $this->getJson('/api/admin/special-requests/log')->assertOk()->json('data');
        $this->assertSame([450, 1], [$log['totals']['collected'], $log['totals']['accepted']]);
        $this->assertSame(['collected', 'decided'], array_column($log['rows'], 'event'));

        $this->signInPortal($this->customer);
        $delivered = $this->getJson($this->forCustomer)->assertOk()->assertJsonPath('data.special_order.customer_status', 'completed')->json('data.special_order');
        // Months later the pictures are still with the request.
        $this->assertSame('yellow yellow / yellow yellow', $this->seenIn($this->picture($delivered['restoration']['pictures'][2]['url'])));
        // Like a custom order: its news come in the conversation, not by email.
        Mail::assertNothingOutgoing();
    }

    #[TestWith(['reject', ['reason' => 'Too fragile'], 'rejected'])]
    #[TestWith(['close', ['note' => 'Changed their mind'], 'closed'])]
    public function test_the_store_ends_it_before_a_price_is_agreed(string $end, array $words, string $status): void
    {
        $this->signInPortal($this->admin);
        $this->postJson($this->forAdmin.'/'.$end, $words)->assertOk()
            ->assertJsonPath('data.request.status', $status)->assertJsonPath('data.request.decision.reason', reset($words));

        $this->signInPortal($this->customer);
        $this->getJson($this->forCustomer)->assertOk()->assertJsonPath('data.special_order.customer_status', $status)
            ->assertJsonPath('data.special_order.rejection_reason', $status === 'rejected' ? 'Too fragile' : null);
        Mail::assertNothingOutgoing();
    }

    public function test_the_store_cancels_it_after_accepting_it(): void
    {
        $this->signInPortal($this->admin);
        $this->postJson($this->forAdmin.'/accept', ['price' => 450])->assertOk();
        $this->postJson($this->forAdmin.'/cancel', ['reason' => 'Lost in the workshop'])->assertOk()
            ->assertJsonPath('data.request.status', 'cancelled')->assertJsonPath('data.request.cancellation.reason', 'Lost in the workshop');

        $this->signInPortal($this->customer);
        $this->getJson($this->forCustomer)->assertOk()->assertJsonPath('data.special_order.customer_status', 'cancelled');
        Mail::assertNothingOutgoing();
    }
}
