<?php

namespace Database\Seeders\Demo;

use App\Models\Cart;
use App\Models\Conversation;
use App\Models\Customer;
use App\Services\backoffice\BackofficeService;
use App\Services\customers\ContactUsService;
use App\Services\messaging\InternalConversationService;
use App\Services\messaging\SupportConversationService;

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
        $id = null;
        foreach ($conversation['messages'] as $index => [$daysAgo, $who, $words]) {
            $this->at($daysAgo, $index, $dice, function () use ($support, $conversation, $who, $words, &$id): void {
                $customer = $this->customers->get($conversation['from']);
                if ($id === null) {
                    $id = $support->createFromCustomer($customer->user, ['subject' => $conversation['subject'], 'body' => $words, ...$this->latestOrder($customer, isset($conversation['order']))])['conversation']['id'];
                } elseif ($who === 'customer') {
                    $support->sendMessageByCustomer($customer->user, $id, $words, null);
                } else {
                    $support->sendMessageByStaff($this->floor->onlineManager(), $id, $words, null);
                    $support->markReadForCustomer($customer->user, $id);
                }
            });
        }
        if (isset($conversation['closed'])) {
            $this->at($conversation['closed'], count($conversation['messages']), $dice, function () use ($support, &$id): void {
                $support->updateStatus($this->floor->onlineManager(), $id, 'closed');
            });
        }
    }

    /** @return array{linked_type?: string, linked_id?: int} */
    private function latestOrder(Customer $customer, bool $wanted): array
    {
        $order = $wanted ? Cart::query()->where('customer_id', $customer->id)->where('status', 'shipped')->latest('placed_at')->value('id') : null;

        return $order === null ? [] : ['linked_type' => 'order', 'linked_id' => $order];
    }

    /** @param array<string, mixed> $contact */
    private function planContact(array $contact, Dice $dice): void
    {
        $this->at($contact['days'], 0, $dice, function () use ($contact, $dice): void {
            $sent = app(ContactUsService::class)->storeWithConversation($this->customers->get($contact['from']), ['subject' => $contact['subject'], 'message' => $contact['message']]);
            if ($contact['answer'] !== null) {
                $this->at($contact['days'] - 1, 0, $dice, function () use ($contact, $sent): void {
                    app(SupportConversationService::class)->sendMessageByStaff($this->floor->onlineManager(), $sent['conversation']['id'], $contact['answer'], null);
                });
            }
        });
    }

    /** @param array<string, mixed> $conversation */
    private function planInTeam(array $conversation, Dice $dice): void
    {
        $messages = app(InternalConversationService::class);
        foreach ($conversation['messages'] as $index => [$daysAgo, $who, $words]) {
            $this->at($daysAgo, $index, $dice, function () use ($messages, $conversation, $who, $words): void {
                $from = $this->floor->person($who);
                $to = $this->floor->person(array_values(array_diff($conversation['between'], [$who]))[0]);
                $id = $messages->startOrFindDirect($from, $to->id)['conversation']['id'];
                // Who writes has read what was there.
                $messages->markRead($from, $id);
                $messages->sendMessage($from, $id, $words, null);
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

    private function at(int $daysAgo, int $index, Dice $dice, \Closure $event): void
    {
        // Messages of one day follow each other: a slot of the day for each.
        $this->floor->onDay($daysAgo, min(0.95, 0.1 + 0.2 * $index + 0.1 * $dice->share()), $event);
    }
}
