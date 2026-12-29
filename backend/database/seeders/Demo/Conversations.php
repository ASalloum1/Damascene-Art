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
use Carbon\CarbonImmutable;
use Closure;

/** The messages of database/demo/messages.php: with the customers, and between the people of the shop. */
final readonly class Conversations
{
    /** What came after these evenings is still unread. A branch rests one day a week and gets less, so its evening is earlier. */
    private const LAST_READING_DAYS_AGO = ['office' => 2, 'branches' => 4];

    public function __construct(private ShopFloor $floor, private Customers $customers, private Occasions $occasions) {}

    public function plan(): void
    {
        $words = require database_path('demo/messages.php');
        foreach ($words['support'] as $number => $conversation) {
            $steps = $this->stepsOf($conversation);
            $days = array_map(fn (array $step): CarbonImmutable => $this->floor->calendar->daysAgo($step[0]), $steps);
            $this->planWithCustomer($conversation['subject'], $steps, $this->moments($steps, $days, new Dice("conversation {$number}")), fn (): ?array => $this->whoAsks($conversation));
        }
        foreach ($words['about_orders'] as $number => $conversation) {
            $this->occasions->await($conversation['when'], $this->floor->calendar->daysAgo($conversation['since']), fn (Cart $order, CarbonImmutable $next): bool => $this->planAboutOrder($conversation, $order, $next, new Dice("order conversation {$number}")));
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

    /**
     * @param  array<string, mixed>  $conversation
     * @return list<array{0: int, 1: string, 2: string, 3?: string}> its messages, and what else the team does with it
     */
    private function stepsOf(array $conversation): array
    {
        return [...$conversation['messages'], ...(isset($conversation['closed']) ? [[$conversation['closed'], 'close', '']] : [])];
    }

    /**
     * @param  list<array{0: int, 1: string, 2: string, 3?: string}>  $steps
     * @param  list<CarbonImmutable>  $moments
     * @param  Closure(): ?array{Customer, array{linked_type?: string, linked_id?: int}}  $whoAsks
     */
    private function planWithCustomer(string $subject, array $steps, array $moments, Closure $whoAsks): void
    {
        $support = app(SupportConversationService::class);
        $id = null;
        $customer = null;
        foreach ($steps as $index => $step) {
            [, $who, $words] = $step;
            $this->floor->timeline->at($moments[$index], function () use ($support, $subject, $whoAsks, $index, $who, $words, $step, &$id, &$customer): void {
                $photo = isset($step[3]) ? $this->floor->photoToSend($step[3]) : null;
                if ($index === 0) {
                    [$customer, $link] = $whoAsks() ?? [null, []];
                    if ($customer !== null) {
                        $first = ['subject' => $subject, 'body' => $this->floor->wordsFor($customer->user, $words), ...$link];
                        $id = ($who === 'customer'
                            ? $support->createFromCustomer($customer->user, $first, $photo)
                            : $support->startByStaff($this->floor->person($who), [...$first, 'customer_user_id' => $customer->user_id], $photo))['conversation']['id'];
                    }

                    return;
                }
                if ($id === null) {
                    return;
                }
                match ($who) {
                    'customer' => $support->sendMessageByCustomer($customer->user, $id, $words, $photo),
                    'claim-admin' => $support->claim($this->floor->admin(), $id, takeover: true),
                    'release' => $support->release($this->floor->admin(), $id),
                    'close' => $support->updateStatus($this->floor->admin(), $id, 'closed'),
                    default => $support->sendMessageByStaff($this->floor->person($who), $id, $this->floor->wordsFor($customer->user, $words), $photo),
                };
                if (in_array($who, ['admin', 'online'], true)) {
                    $support->markReadForCustomer($customer->user, $id);
                }
            });
        }
    }

    /**
     * @param  array<string, mixed>  $conversation
     * @return bool whether the order fits the conversation, which is planned then
     */
    private function planAboutOrder(array $conversation, Cart $order, CarbonImmutable $next, Dice $dice): bool
    {
        $request = in_array($conversation['when'], [Occasions::RETURN_ASKED, Occasions::REFUNDED], true) ? CustomerReturnRequest::query()->where('cart_id', $order->id)->first() : null;
        $steps = $this->stepsOf($conversation);
        $firstDay = $this->floor->calendar->dayPlayed()->addDay();
        $moments = $this->moments($steps, array_map(fn (array $step): CarbonImmutable => $firstDay->addDays($step[0]), $steps), $dice);
        $before = $conversation['next'] ?? 0;
        $fits = $order->productCarts()->sum('count') >= ($conversation['pieces'] ?? 1)
            && ($before === 0 || ($moments[$before - 1] < $next && $next < $firstDay->addDays($conversation['within'] + 1)))
            && ($conversation['when'] !== Occasions::REFUNDED || $request !== null);
        if ($fits) {
            foreach ($before === 0 ? [] : range($before, count($steps) - 1) as $number => $index) {
                $moments[$index] = $moments[$index]->max($next->addHours($number + 1));
            }
            $link = $request === null ? ['linked_type' => 'order', 'linked_id' => $order->id] : ['linked_type' => 'return_request', 'linked_id' => $request->id];
            $this->planWithCustomer($conversation['subject'], $steps, $moments, fn (): array => [Customer::query()->findOrFail($order->customer_id), $link]);
        }

        return $fits;
    }

    /**
     * The customer of a conversation, and what it is about when that is more than a question.
     *
     * @param  array<string, mixed>  $conversation
     * @return array{Customer, array{linked_type?: string, linked_id?: int}}|null null when nobody has such a thing yet
     */
    private function whoAsks(array $conversation): ?array
    {
        $customer = isset($conversation['from']) ? $this->customers->get($conversation['from']) : null;
        [$type, $thing] = match ($conversation['about'] ?? null) {
            null => [null, null],
            'order' => ['order', Cart::query()->where('customer_id', $customer->id)->whereIn('status', ['shipped', 'completed'])->latest('shipped_at')->first()],
            'return' => ['return_request', CustomerReturnRequest::query()->where('customer_id', $customer->id)->latest('id')->first()],
            'review' => ['product_review', RateFeedbackProduct::query()->where('rate', '<=', 3)->where('status', 'published')->whereNotNull('feedback')->whereNotIn('customer_id', $this->customers->inScenes())->latest('id')->first()],
        };
        if ($type === null) {
            return [$customer, []];
        }

        return $thing === null ? null : [$customer ?? Customer::query()->findOrFail($thing->customer_id), ['linked_type' => $type, 'linked_id' => $thing->id]];
    }

    /** @param array<string, mixed> $contact */
    private function planContact(array $contact, Dice $dice): void
    {
        $share = 0.1 + 0.1 * $dice->share();
        $this->floor->onDay($contact['days'], $share, function () use ($contact, $share): void {
            $sent = app(ContactUsService::class)->storeWithConversation($this->customers->get($contact['from']), ['subject' => $contact['subject'], 'message' => $contact['message']]);
            if ($contact['answer'] !== null) {
                $this->floor->timeline->at($this->floor->nextTime(ShopFloor::ONLINE, CarbonImmutable::now()->addHours(12), $share), function () use ($contact, $sent): void {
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
        $moments = $this->moments($conversation['messages'], array_map(fn (array $message): CarbonImmutable => $this->floor->calendar->daysAgo($message[0]), $conversation['messages']), $dice);
        foreach ($conversation['messages'] as $index => $message) {
            [, $who, $words] = $message;
            $this->floor->timeline->at($moments[$index], function () use ($messages, $conversation, $who, $words, $message): void {
                $from = $this->floor->person($who);
                $to = $this->floor->person(array_values(array_diff($conversation['between'], [$who]))[0]);
                $id = $messages->startOrFindDirect($from, $to->id)['conversation']['id'];
                // Who writes has read what was there.
                $messages->markRead($from, $id);
                $messages->sendMessage($from, $id, $this->floor->wordsFor($to, $words), isset($message[3]) ? $this->floor->photoToSend($message[3]) : null);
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

    /**
     * When each step of a conversation happens. Those of one day follow each other, and the staff writes on the next
     * day it works, but on the last day of the story even when the office rests.
     *
     * @param  list<array{0: int, 1: string}>  $steps
     * @param  list<CarbonImmutable>  $days
     * @return list<CarbonImmutable>
     */
    private function moments(array $steps, array $days, Dice $dice): array
    {
        $moments = [];
        $last = null;
        $slot = 0;
        foreach ($days as $index => $day) {
            $day = $last === null ? $day : $day->max($last);
            if ($steps[$index][1] !== 'customer') {
                $person = in_array($steps[$index][1], ['claim-admin', 'release', 'close'], true) ? 'admin' : $steps[$index][1];
                $works = $this->floor->workingDay($this->floor->workplaceOf($person), $day);
                $day = $day < $this->floor->calendar->today || $works <= $this->floor->calendar->today ? $works : $day;
            }
            $slot = $last !== null && $day->equalTo($last) ? $slot + 1 : 0;
            $last = $day;
            $moments[] = $this->floor->calendar->during($day, min(0.95, 0.1 + 0.2 * $slot + 0.1 * $dice->share()));
        }

        return $moments;
    }
}
