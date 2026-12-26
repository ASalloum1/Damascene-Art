<?php

namespace Tests\Feature\SpecialRequests;

use App\Models\SystemNotification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\SendsRestorations;
use Tests\TestCase;

/**
 * #415: a restoration request is a custom order with a mark, so any place that reads the `type` column alone
 * calls it «طلب مخصص». This walks the three kinds of request through every place that names one.
 */
class RestorationRequestNamesTest extends TestCase
{
    use RefreshDatabase;
    use SendsRestorations;

    private User $customer;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['queue.default' => 'database']);
        $this->admin = $this->createAdmin();
        $this->customer = $this->signedInCustomer();
    }

    /** `:id` is the request's number, and the customer is Rama Ali. */
    #[TestWith(['restoration', [
        'title' => 'طلب ترميم جديد',
        'sentence' => "طلب ترميم جديد #:id من \u{2068}Rama Ali\u{2069}.",
        'subject' => 'طلب ترميم #:id',
        'quote' => 'السعر المقترح لطلب الترميم #:id: $450. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.',
        'type' => 'custom',
        'said' => 'The lid is broken.',
    ]])]
    #[TestWith(['custom', [
        'title' => 'طلب مخصص جديد',
        'sentence' => "طلب مخصص جديد #:id من \u{2068}Rama Ali\u{2069}.",
        'subject' => 'طلب مخصص #:id',
        'quote' => 'السعر المقترح لطلبك المخصص #:id: $450. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.',
        'type' => 'custom',
        'said' => null,
    ]])]
    #[TestWith(['wholesale', [
        'title' => 'طلب جملة جديد',
        'sentence' => "طلب جملة جديد #:id من \u{2068}Rama Ali\u{2069}: \u{2068}Jasmine\u{2069}.",
        'subject' => 'طلب جملة #:id',
        'quote' => 'السعر المقترح لطلب الجملة #:id: $450. إن كان مناسباً، ردّ علينا بموافقتك لنبدأ التجهيز.',
        'type' => 'wholesale',
        'said' => 'Jasmine',
    ]])]
    public function test_every_place_names_the_request_by_its_kind(string $kind, array $expected): void
    {
        $id = $this->sent($kind);
        $expected = array_map(fn (?string $words): ?string => $words === null ? null : str_replace(':id', (string) $id, $words), $expected);
        $restoration = $kind === 'restoration';

        $notification = SystemNotification::query()->sole();
        $this->assertSame($expected['title'], $notification->title);
        $this->assertSame($expected['sentence'], $notification->description);
        $this->assertSame($kind, $notification->translation['type']);

        // The customer's list of what a message can be about.
        $this->assertSame([$kind], array_column($this->getJson('/api/customers/support-conversations/linkables')->json('data.special_orders'), 'order_type'));

        $this->signInPortal($this->admin);
        $onBoard = $this->getJson('/api/admin/special-requests')->assertOk()->json('data.requests.0');
        $this->assertSame([$expected['type'], $restoration], [$onBoard['type'], $onBoard['restoration'] !== null]);

        $today = $this->getJson('/api/admin/daily-log')->assertOk()->json('data.entries.0');
        $this->assertSame([$expected['type'], $restoration], [$today['type'], $today['restoration']]);
        $this->assertSame($expected['type'].':'.$id, $today['id']);
        $this->assertSame($expected['said'], $today['description']);

        // The price goes to the customer in a conversation that carries the request's name.
        $quoted = $this->postJson("/api/admin/special-requests/{$id}/quote", ['price' => 450])->assertOk();
        $conversation = $quoted->json('data.request.support_conversation.id');
        $thread = $this->getJson("/api/staff/support-conversations/{$conversation}")->assertOk();
        $this->assertSame($expected['subject'], $thread->json('data.conversation.subject'));
        $this->assertSame($kind, $thread->json('data.conversation.linked_record.order_type'));
        $this->assertSame([$expected['quote']], array_column($thread->json('data.messages'), 'body'));

        $this->postJson("/api/admin/special-requests/{$id}/reject")->assertOk();
        $logged = $this->getJson('/api/admin/special-requests/log')->assertOk()->json('data.rows.0.request');
        $this->assertSame([$expected['type'], $restoration], [$logged['type'], $logged['restoration'] !== null]);

        $this->signInPortal($this->customer);
        $this->assertSame($expected['subject'], $this->getJson("/api/customers/support-conversations/{$conversation}")->json('data.conversation.subject'));
        $this->assertSame($kind, $this->getJson('/api/customers/support-conversations')->json('data.conversations.0.linked_record.order_type'));
    }

    /** An admin whose list is still empty gets the latest requests in it: by the same names. */
    public function test_the_first_notifications_of_an_empty_list_name_a_restoration_too(): void
    {
        $this->sent('restoration');
        SystemNotification::query()->delete();

        $this->signInPortal($this->admin);
        $titles = array_column($this->getJson('/api/admin/notifications')->assertOk()->json('data.notifications'), 'title');

        $this->assertContains('طلب ترميم جديد', $titles);
        $this->assertNotContains('طلب مخصص جديد', $titles);
    }

    private function sent(string $kind): int
    {
        $answer = match ($kind) {
            'restoration' => $this->post('/api/customers/restoration-requests', [
                'photo' => $this->photo(), 'note' => 'The lid is broken.', 'request_key' => (string) Str::uuid(),
            ], ['Accept' => 'application/json']),
            'custom' => $this->postJson('/api/customers/special-orders', [
                'type' => 'custom', 'budget' => 320, 'lines' => [['quantity' => 1, 'description' => 'Inlaid box']],
            ]),
            'wholesale' => $this->postJson('/api/customers/special-orders', [
                'type' => 'wholesale', 'organization' => ['name' => 'Jasmine', 'type' => 'hotel'],
                'contact' => ['phone' => '+963 944 123 456'], 'delivery' => ['city' => 'Damascus'],
                'lines' => [['quantity' => 40, 'description' => 'Copper trays']],
            ]),
        };

        return $answer->assertCreated()->json('data.special_order.id');
    }
}
