<?php

namespace App\Services\assistant;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Services\customers\CustomerPortalService;
use App\Services\returns\OrderReturnWindow;
use App\Services\shared\ChatbotService;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use App\Support\DomesticDelivery;
use App\Support\ReturnWindow;
use App\Support\Storefront;
use DateTimeInterface;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;

/**
 * Answers a customer about their own orders (#199). Its model only says which orders are meant and what about them.
 * Every word that the customer reads is written here from what the shop has recorded, so a wrong choice shows
 * another order of the same customer, never a wrong stage or day.
 */
final class OrdersAgent implements Agent
{
    public const MOST_SHOWN = 3;

    /** The latest orders that the model hears of. Older ones are in «طلباتي». */
    private const MOST_KNOWN = 5;

    private const OVER = ['cancelled', 'returned', 'refused'];

    public function __construct(
        private readonly ChatbotService $chatbot,
        private readonly CustomerPortalService $shop,
    ) {}

    public function answer(Question $question, string $language): Answer
    {
        if ($question->customer === null) {
            return new Answer(Sentences::say('order.sign_in', $language), signIn: true);
        }
        $orders = $this->shop->latestOrders($question->customer, self::MOST_KNOWN);
        if ($orders->isEmpty()) {
            return new Answer(Sentences::say('order.none', $language));
        }

        $step = $this->chatbot->step('orders', $question, $language, [
            'conversation_history' => self::withRows($question->history, $orders),
            'today' => BusinessDay::today()->date(),
            'orders' => $orders->map(fn (Cart $order, int $place): array => self::forModel($order, $place + 1, $language))->all(),
        ], mustFinish: true);
        $rows = $step['arguments']['rows'] ?? null;
        if ($rows === []) {
            return new Answer(Sentences::say('order.missing', $language));
        }

        $meant = collect(is_array($rows) ? $rows : [])->filter(fn (mixed $row): bool => is_int($row))->unique()
            ->map(fn (int $row): ?Cart => $orders->get($row - 1))->filter()->take(self::MOST_SHOWN)->values();
        if ($step !== null && $meant->isEmpty()) {
            Log::notice('OrdersAgent::answer was given no order that it could use.', ['agent' => 'orders']);
        }
        if ($meant->count() === 1) {
            return new Answer(self::about($meant[0], $step['arguments']['about'] ?? null, $language), orders: $meant->all());
        }

        // Without a choice the latest ones answer most questions all the same.
        return new Answer(Sentences::say('order.several', $language), orders: ($meant->isEmpty() ? $orders->take(self::MOST_SHOWN) : $meant)->all());
    }

    private static function about(Cart $order, mixed $subject, string $language): string
    {
        $page = ['order' => Storefront::url("orders/$order->id")];

        return match ($subject) {
            'arrival' => self::arrival($order, $language),
            'products' => Sentences::say('order.products', $language, ['products' => self::products($order, $language)]),
            'return' => self::return($order, $language),
            'amount', 'other' => Sentences::say("order.$subject", $language, $page),
            default => self::stage($order, $language),
        };
    }

    private static function stage(Cart $order, string $language): string
    {
        $status = ApiPresenter::normalizeOrderStatus($order->status);
        $since = in_array($status, ['new', 'processing'], true)
            ? $order->placed_at ?? $order->created_at
            : $order->getAttribute(Cart::STAGE_DATE_COLUMNS[$status]);

        return $since === null
            ? Sentences::say("order.stage_without_day.$status", $language)
            : Sentences::say("order.stage.$status", $language, ['day' => self::day($since, $language)]);
    }

    /** The shop promises no day, and only the team can ask the shipping company. */
    private static function arrival(Cart $order, string $language): string
    {
        $isOver = in_array(ApiPresenter::normalizeOrderStatus($order->status), ['completed', ...self::OVER], true);

        return self::stage($order, $language).($isOver ? '' : "\n\n".Sentences::say('order.arrival', $language));
    }

    private static function return(Cart $order, string $language): string
    {
        $window = OrderReturnWindow::summary($order);

        return match (true) {
            in_array(ApiPresenter::normalizeOrderStatus($order->status), self::OVER, true) => self::stage($order, $language),
            ! DomesticDelivery::includes($order) => Sentences::say('order.return_abroad', $language),
            $window === null => Sentences::say('order.return_later', $language, ['days' => (string) ReturnWindow::DAYS]),
            default => Sentences::say($window['open'] ? 'order.return_open' : 'order.return_over', $language, ['day' => self::day(BusinessDay::fromDate($window['ends_on'])->start, $language)]),
        };
    }

    private static function products(Cart $order, string $language): string
    {
        return $order->productCarts->map(fn (ProductCart $line): string => self::name($line, $language).($line->count > 1 ? " ($line->count)" : ''))
            ->implode(Sentences::say('order.and', $language));
    }

    /** As it was sold, in the language of the conversation where the shop has it. */
    private static function name(ProductCart $line, string $language): string
    {
        $english = $language === 'en' ? $line->product_snapshot['english_name'] ?? $line->product?->english_name : null;

        return $english ?: $line->soldName();
    }

    /** «27 كانون الأول 2026», as on the site and in the emails. */
    private static function day(DateTimeInterface $moment, string $language): string
    {
        return BusinessDay::containing($moment)->start->locale($language === 'ar' ? 'ar_SY' : 'en')->isoFormat('D MMMM YYYY');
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
            'products' => $order->productCarts->map(fn (ProductCart $line): array => ['name' => self::name($line, $language), 'count' => (int) $line->count])->values()->all(),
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
