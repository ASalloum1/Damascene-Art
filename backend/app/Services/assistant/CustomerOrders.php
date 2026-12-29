<?php

namespace App\Services\assistant;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Services\customers\CustomerPortalService;
use App\Services\shared\ChatbotService;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;

/** The signed-in customer's latest orders, and which of them a question means (#199). Orders of anybody else are never read. */
final class CustomerOrders
{
    public const MOST_SHOWN = 3;

    /** The latest orders that the model hears of. Older ones are in «طلباتي». */
    private const MOST_KNOWN = 5;

    public function __construct(
        private readonly ChatbotService $chatbot,
        private readonly CustomerPortalService $shop,
    ) {}

    /** @return Collection<int, Cart> the newest first */
    public function latest(Question $question): Collection
    {
        return $question->customer === null ? collect() : $this->shop->latestOrders($question->customer, self::MOST_KNOWN)->toBase();
    }

    /**
     * Asks the model which of $orders are meant, and what about them.
     *
     * @param  Collection<int, Cart>  $orders
     * @return array{orders: Collection<int, Cart>, about: mixed}|null null without a choice that can be used; no orders when none of them fits
     */
    public function meant(Question $question, Collection $orders, string $language): ?array
    {
        try {
            $step = $this->chatbot->step('orders', $question, $language, [
                'conversation_history' => self::withRows($question->history, $orders),
                'today' => BusinessDay::today()->date(),
                'orders' => $orders->map(fn (Cart $order, int $place): array => self::forModel($order, $place + 1, $language))->all(),
            ], mustFinish: true);
        } catch (AssistantUnavailable) {
            // Both callers can still help without picking an order: show the latest rows or prepare the message.
            return null;
        }
        if ($step === null) {
            return null;
        }

        $rows = $step['arguments']['rows'] ?? null;
        $meant = collect(is_array($rows) ? $rows : [])->filter(fn (mixed $row): bool => is_int($row))->unique()
            ->map(fn (int $row): ?Cart => $orders->get($row - 1))->filter()->take(self::MOST_SHOWN)->values();
        if ($meant->isEmpty() && $rows !== []) {
            Log::notice('CustomerOrders::meant was given no order that it could use.', ['agent' => 'orders']);

            return null;
        }

        return ['orders' => $meant, 'about' => $step['arguments']['about'] ?? null];
    }

    /** As it was sold, in the language of the conversation where the shop has it. */
    public static function nameOf(ProductCart $line, string $language): string
    {
        $english = $language === 'en' ? $line->product_snapshot['english_name'] ?? $line->product?->english_name : null;

        return $english ?: $line->soldName();
    }

    /**
     * What the model hears of an order: no amount, no address, nothing about the customer.
     *
     * @return array<string, mixed>
     */
    private static function forModel(Cart $order, int $row, string $language): array
    {
        return [
            'row' => $row,
            'number' => ApiPresenter::orderNumber($order),
            'placed_on' => BusinessDay::containing($order->placed_at ?? $order->created_at)->date(),
            'stage' => ApiPresenter::normalizeOrderStatus($order->status),
            'products' => $order->productCarts->map(fn (ProductCart $line): array => ['name' => self::nameOf($line, $language), 'count' => (int) $line->count])->values()->all(),
        ];
    }

    /**
     * Which of these orders an earlier answer was about. The ids come from the browser, so one that is not among them says nothing.
     *
     * @param  list<array{role: string, content: string, orders?: list<int>}>  $history
     * @param  Collection<int, Cart>  $orders
     * @return list<array{role: string, content: string, orders_shown?: list<int>}>
     */
    private static function withRows(array $history, Collection $orders): array
    {
        $rows = $orders->pluck('id')->flip();

        return array_map(function (array $turn) use ($rows): array {
            $shown = $rows->only($turn['orders'] ?? [])->map(fn (int $place): int => $place + 1)->values()->all();

            return [...Arr::only($turn, ['role', 'content']), ...($shown === [] ? [] : ['orders_shown' => $shown])];
        }, $history);
    }
}
