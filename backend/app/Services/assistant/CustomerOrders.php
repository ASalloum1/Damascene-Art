<?php

namespace App\Services\assistant;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Services\customers\CustomerPortalService;
use App\Services\search\SearchText;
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
    public const MOST_KNOWN = 5;

    public function __construct(
        private readonly ChatbotService $chatbot,
        private readonly CustomerPortalService $shop,
    ) {}

    /** @return Collection<int, Cart> the newest first */
    public function latest(Question $question, array $stages = []): Collection
    {
        return $question->customer === null ? collect() : $this->shop->latestOrders($question->customer, self::MOST_KNOWN, $stages)->toBase();
    }

    /**
     * Number the received lines across orders. These positions, never database ids, are all the model can return.
     *
     * @param  Collection<int, Purchase>  $rows
     * @return list<int> zero-based positions, or none when the answer cannot be used
     */
    public function matchingItems(Question $question, Collection $rows, string $language): array
    {
        $orders = $rows->pluck('order')->unique('id')->values();
        $items = $rows->mapWithKeys(fn (Purchase $row, int $i) => [$row->line->id => $i + 1]);
        try {
            $step = $this->chatbot->step('orders', $question, $language, [
                'choosing' => true,
                'conversation_history' => self::withRows($question->history, $orders),
                'today' => BusinessDay::today()->date(),
                'orders' => $orders->map(fn (Cart $order, int $i) => self::forModel($order, $i + 1, $language, $items))->all(),
            ], mustFinish: true);
        } catch (AssistantUnavailable) {
            // The customer can choose from all of them.
            return [];
        }
        $picks = $step['arguments']['rows'] ?? null;
        $kind = $step['arguments']['kind'] ?? null;
        if (($step['tool'] ?? null) !== 'answer_orders' || ! is_array($picks) || ! array_is_list($picks)
            || ! is_string($kind) || ! Purchase::terms($kind) || array_diff(SearchText::words($kind), SearchText::words($question->message))
            || ! array_all($picks, fn ($item) => is_int($item) && $rows->has($item - 1))) {
            return [];
        }

        return array_map(fn (int $item) => $item - 1, $picks);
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
    private static function forModel(Cart $order, int $row, string $language, ?Collection $items = null): array
    {
        return [
            'row' => $row,
            'number' => ApiPresenter::orderNumber($order),
            'placed_on' => BusinessDay::containing($order->placed_at ?? $order->created_at)->date(),
            'stage' => ApiPresenter::normalizeOrderStatus($order->status),
            'products' => $order->productCarts->filter(fn (ProductCart $line) => ! $items || $items->has($line->id))
                ->map(fn (ProductCart $line): array => [
                    'name' => self::nameOf($line, $language), 'count' => (int) $line->count,
                    ...($items ? ['item' => $items[$line->id]] : []),
                ])->values()->all(),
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
        $rows = $orders->mapWithKeys(fn (Cart $order, int $place): array => [$order->id => $place + 1])->all();

        return array_map(function (array $turn) use ($rows): array {
            $shown = Question::inDisplayOrder($turn['orders'] ?? [], $rows);

            return [...Arr::only($turn, ['role', 'content']), ...($shown === [] ? [] : ['orders_shown' => $shown])];
        }, $history);
    }
}
