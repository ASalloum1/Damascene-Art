<?php

namespace Database\Seeders\Demo;

use App\Models\Cart;
use App\Models\Conversation;
use App\Models\Customer;
use App\Models\CustomerReturnRequest;
use App\Models\RateFeedbackProduct;
use App\Services\backoffice\BackofficeService;
use App\Services\customers\ContactUsService;
use App\Services\messaging\InternalConversationService;
use App\Services\messaging\SupportConversationService;
use Closure;

/** The messages of database/demo/messages.php: with the customers, and between the people of the shop. */
final readonly class Conversations
{
    /** What came after these evenings is still unread. A branch rests one day a week and gets less, so its evening is earlier. */
    private const LAST_READING_DAYS_AGO = ['office' => 2, 'branches' => 4];

    public function __construct(private ShopFloor $floor, private Customers $customers) {}

    public function plan(): void
    {
        $words = require database_path('demo/messages.php');
        foreach ($words['support'] as $number => $conversation) {
            $this->planWithCustomer($conversation, new Dice("conversation {$number}"));
        }
        foreach ($words['contact'] as $number => $contact) {
            $this->planContact($contact, new Dice("contact {$number}"));
        }
        foreach ($words['team'] as $number => $conversation) {
            $this->planInTeam($conversation, new Dice("team {$number}"));
        }
        $this->floor->onDay(self::LAST_READING_DAYS_AGO['branches'], 1, $this->branchesRead(...));
        $this->floor->onDay(self::LAST_READING_DAYS_AGO['office'], 1, $this->officeReads(...));
    }

    /** @param array<string, mixed> $conversation */
    private function planWithCustomer(array $conversation, Dice $dice): void
    {
        $support = app(SupportConversationService::class);
        $steps = [...$conversation['messages'], ...(isset($conversation['closed']) ? [[$conversation['closed'], 'close', '']] : [])];
        $id = null;
        $customer = null;
        foreach ($steps as $index => $step) {
            [$daysAgo, $who, $words] = $step;
            $this->at($daysAgo, $this->slot($steps, $index), $dice, function () use ($support, $conversation, $who, $words, $step, &$id, &$customer): void {
                $photo = isset($step[3]) ? $this->floor->photoToSend($step[3]) : null;
                if ($id === null) {
                    [$customer, $link] = $this->whoAsks($conversation);
                    if ($customer !== null) {
                        $first = ['subject' => $conversation['subject'], 'body' => $words, ...$link];
                        $id = ($who === 'customer'
                            ? $support->createFromCustomer($customer->user, $first, $photo)
                            : $support->startByStaff($this->floor->person($who), [...$first, 'customer_user_id' => $customer->user_id], $photo))['conversation']['id'];
                    }

                    return;
                }
                match ($who) {
                    'customer' => $support->sendMessageByCustomer($customer->user, $id, $words, $photo),
                    'claim-admin' => $support->claim($this->floor->admin(), $id, takeover: true),
                    'release' => $support->release($this->floor->admin(), $id),
                    'close' => $support->updateStatus($this->floor->admin(), $id, 'closed'),
                    default => $support->sendMessageByStaff($this->floor->person($who), $id, $words, $photo),
                };
                if (in_array($who, ['admin', 'online'], true)) {
                    $support->markReadForCustomer($customer->user, $id);
                }
            });
        }
    }

    /**
     * The customer of a conversation, and what it is about when that is more than a question.
     *
     * @param  array<string, mixed>  $conversation
     * @return array{?Customer, array{linked_type?: string, linked_id?: int}} no customer when nobody has such a thing yet
     */
    private function whoAsks(array $conversation): array
    {
        $customer = isset($conversation['from']) ? $this->customers->get($conversation['from']) : null;
        [$type, $things] = match ($conversation['about'] ?? null) {
            null => [null, null],
            'order' => ['order', Cart::query()->whereIn('status', ['shipped', 'completed'])->whereRaw('(SELECT SUM(count) FROM product_carts WHERE cart_id = carts.id) >= ?', [$conversation['pieces'] ?? 1])->orderByDesc('shipped_at')],
            'return' => ['return_request', CustomerReturnRequest::query()->latest('id')],
            'review' => ['product_review', RateFeedbackProduct::query()->where('rate', '<=', 3)->whereNotNull('feedback')->latest('id')],
        };
        if ($type === null) {
            return [$customer, []];
        }
        $thing = $things->when($customer !== null, fn ($query) => $query->where('customer_id', $customer->id), fn ($query) => $query->whereNotIn('customer_id', $this->customers->inScenes()))->first();

        return $thing === null ? [$customer, []] : [$customer ?? Customer::query()->findOrFail($thing->customer_id), ['linked_type' => $type, 'linked_id' => $thing->id]];
    }

    /** @param array<string, mixed> $contact */
    private function planContact(array $contact, Dice $dice): void
    {
        $this->at($contact['days'], 0, $dice, function () use ($contact, $dice): void {
            $sent = app(ContactUsService::class)->storeWithConversation($this->customers->get($contact['from']), ['subject' => $contact['subject'], 'message' => $contact['message']]);
            if ($contact['answer'] !== null) {
                $this->at($contact['days'] - 1, 0, $dice, function () use ($contact, $sent): void {
                    $support = app(SupportConversationService::class);
                    $support->sendMessageByStaff($this->floor->onlineManager(), $sent['conversation']['id'], $contact['answer'], null);
                    app(BackofficeService::class)->updateMessageStatus('contact', $sent['contact_us']->id, ['status' => 'replied', 'reply' => $contact['answer']]);
                    $support->updateStatus($this->floor->onlineManager(), $sent['conversation']['id'], 'closed');
                });
            }
        });
    }

    /** @param array<string, mixed> $conversation */
    private function planInTeam(array $conversation, Dice $dice): void
    {
        $messages = app(InternalConversationService::class);
        foreach ($conversation['messages'] as $index => $message) {
            [$daysAgo, $who, $words] = $message;
            $this->at($daysAgo, $this->slot($conversation['messages'], $index), $dice, function () use ($messages, $conversation, $who, $words, $message): void {
                $from = $this->floor->person($who);
                $to = $this->floor->person(array_values(array_diff($conversation['between'], [$who]))[0]);
                $id = $messages->startOrFindDirect($from, $to->id)['conversation']['id'];
                // Who writes has read what was there.
                $messages->markRead($from, $id);
                $messages->sendMessage($from, $id, $words, isset($message[3]) ? $this->floor->photoToSend($message[3]) : null);
            });
        }
    }

    private function branchesRead(): void
    {
        foreach ($this->floor->branches() as $branch) {
            app(BackofficeService::class)->markAllNotificationsRead($this->floor->place($branch), $this->floor->keeperOf($branch));
        }
    }

    private function officeReads(): void
    {
        app(BackofficeService::class)->markAllNotificationsRead(null, $this->floor->admin());
        app(BackofficeService::class)->markAllOnlineManagerNotificationsRead($this->floor->onlineManager());
        foreach (Conversation::query()->where('kind', 'customer_support')->pluck('id') as $id) {
            foreach ([$this->floor->admin(), $this->floor->onlineManager()] as $reader) {
                if (app(SupportConversationService::class)->canAccessSupportChannel($reader, $id)) {
                    app(SupportConversationService::class)->markReadForStaff($reader, $id);
                }
            }
        }
    }

    /** @param list<array{0: int}> $messages */
    private function slot(array $messages, int $index): int
    {
        return count(array_filter(array_slice($messages, 0, $index), fn (array $earlier): bool => $earlier[0] === $messages[$index][0]));
    }

    /** The messages of one day follow each other: a slot of the day for each. */
    private function at(int $daysAgo, int $slot, Dice $dice, Closure $event): void
    {
        $this->floor->onDay($daysAgo, min(0.95, 0.1 + 0.2 * $slot + 0.1 * $dice->share()), $event);
    }
}
