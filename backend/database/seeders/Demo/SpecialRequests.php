<?php

namespace Database\Seeders\Demo;

use App\Models\SpecialOrder;
use App\Services\admins\SpecialRequestQuoteService;
use App\Services\admins\SpecialRequestStageService;
use App\Services\customers\SpecialOrderService;
use App\Services\messaging\SupportConversationService;

/** The custom orders and wholesale requests of database/demo/requests.php, one at every stage. */
final readonly class SpecialRequests
{
    public function __construct(private ShopFloor $floor, private Customers $customers) {}

    public function plan(): void
    {
        $calendar = $this->floor->calendar;
        foreach (require database_path('demo/requests.php') as $number => $request) {
            $dice = new Dice("request {$number}");
            $this->floor->onDay($request['asked'], 0.5 * $dice->share(), function () use ($request, $calendar): void {
                $order = $this->ask($request);
                $day = $calendar->dayPlayed();
                foreach ($request['steps'] as $index => $step) {
                    $share = 0.55 + 0.4 * ($index + 1) / count($request['steps']);
                    // The customer writes on any day, and the admin when the office is open.
                    $day = $calendar->daysAgo($step[0])->max($day);
                    $day = $step[1] === 'answer' ? $day : $this->floor->workingDay(ShopFloor::WAREHOUSE, $day);
                    $this->floor->timeline->at($calendar->during($day, $share), fn () => $this->follow($order->fresh(), $step[1], $step[2] ?? null));
                }
            });
        }
    }

    /** @param array<string, mixed> $request */
    private function ask(array $request): SpecialOrder
    {
        $wholesale = $request['type'] === SpecialOrder::TYPE_WHOLESALE ? [
            'organization' => ['name' => $request['organization'][0], 'type' => $request['organization'][1]],
            'contact' => ['phone' => $request['phone']],
            'delivery' => ['city' => $request['city'], 'date' => isset($request['in_days']) ? $this->floor->calendar->today->addDays($request['in_days'])->toDateString() : null],
            'budget_basis' => $request['budget_basis'] ?? null, 'customizations' => $request['customizations'], 'notes' => $request['notes'] ?? null,
        ] : [];

        $customer = $this->customers->get($request['customer']);

        return app(SpecialOrderService::class)->store($customer, [
            'type' => $request['type'], 'budget' => $request['budget'], ...$wholesale,
            'lines' => array_map(fn (array $line): array => [
                'product_id' => $line[0] === null ? null : $this->floor->productId($line[0]), 'quantity' => $line[1],
                'description' => $line[2] === null ? null : $this->floor->wordsFor($customer->user, $line[2]),
            ], $request['lines']),
        ]);
    }

    private function follow(SpecialOrder $order, string $step, int|string|null $with): void
    {
        $admin = $this->floor->admin();
        $stages = app(SpecialRequestStageService::class);
        match ($step) {
            'open' => $stages->open($order),
            'say' => $this->say($order, $with),
            'answer' => $this->answer($order, $with),
            'quote' => app(SpecialRequestQuoteService::class)->send($order, $with, null, $admin),
            'accept' => $stages->accept($order, $with, $admin),
            'reject' => $stages->reject($order, $with, $admin),
            'close' => $stages->close($order, $with, $admin),
            'ship' => $stages->advance($order, 'shipped', $admin),
            'deliver' => $stages->advance($order, 'completed', $admin, $with),
            'cancel' => $stages->cancel($order, $with, $admin),
        };
        // What was agreed is done: the conversation leaves the list of those that wait for an answer.
        $conversation = in_array($step, ['reject', 'close', 'deliver', 'cancel'], true) ? $this->conversationAbout($order) : null;
        if ($conversation !== null) {
            app(SupportConversationService::class)->updateStatus($admin, $conversation, 'closed');
        }
    }

    private function say(SpecialOrder $order, string $words): void
    {
        $words = $this->floor->wordsFor($order->customer->user, $words);
        $conversations = app(SupportConversationService::class);
        $conversation = $this->conversationAbout($order);
        if ($conversation === null) {
            $conversations->startByStaff($this->floor->admin(), [
                'customer_user_id' => $order->customer->user_id, 'linked_type' => 'special_order', 'linked_id' => $order->id, 'body' => $words,
            ]);
        } else {
            $conversations->sendMessageByStaff($this->floor->admin(), $conversation, $words, null);
        }
    }

    private function answer(SpecialOrder $order, string $words): void
    {
        app(SupportConversationService::class)->sendMessageByCustomer($order->customer->user, $this->conversationAbout($order), $words, null);
    }

    private function conversationAbout(SpecialOrder $order): ?int
    {
        return app(SupportConversationService::class)->conversationsLinkedTo($this->floor->admin(), 'special_order', [$order->id])[$order->id]['id'] ?? null;
    }
}
