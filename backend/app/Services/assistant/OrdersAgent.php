<?php

namespace App\Services\assistant;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Services\returns\OrderReturnWindow;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use App\Support\DomesticDelivery;
use App\Support\ReturnWindow;
use App\Support\Storefront;
use DateTimeInterface;

/**
 * Answers a customer about their own orders (#199). Its model only says which orders are meant and what about them.
 * Every word that the customer reads is written here from what the shop has recorded, so a wrong choice shows
 * another order of the same customer, never a wrong stage or day.
 */
final class OrdersAgent implements Agent
{
    private const OVER = ['cancelled', 'returned', 'refused'];

    public function __construct(private readonly CustomerOrders $orders) {}

    public function answer(Question $question, string $language, array $details = []): Answer
    {
        if ($question->customer === null) {
            return new Answer(Sentences::say('order.sign_in', $language), orders: [], signIn: true);
        }
        $latest = $this->orders->latest($question);
        if ($latest->isEmpty()) {
            return new Answer(Sentences::say('order.none', $language), orders: []);
        }

        $meant = $this->orders->meant($question, $latest, $language);

        return match ($meant === null ? null : $meant['orders']->count()) {
            // Without a choice the latest ones answer most questions all the same.
            null => new Answer(Sentences::say('order.several', $language), orders: $latest->take(CustomerOrders::MOST_SHOWN)->all()),
            0 => new Answer(Sentences::say('order.missing', $language), orders: [], weak: true),
            1 => new Answer(self::about($meant['orders'][0], $meant['about'], $language), orders: $meant['orders']->all()),
            default => new Answer(Sentences::say('order.several', $language), orders: $meant['orders']->all()),
        };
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
        $open = $order->productCarts->contains(fn (ProductCart $line): bool => $line->returnedOrdinals() !== []) ? 'order.return_rest' : 'order.return_open';

        return match (true) {
            in_array(ApiPresenter::normalizeOrderStatus($order->status), self::OVER, true) => self::stage($order, $language),
            ! DomesticDelivery::includes($order) => Sentences::say('order.return_abroad', $language),
            $window === null => Sentences::say('order.return_later', $language, ['days' => (string) ReturnWindow::DAYS]),
            default => Sentences::say($window['open'] ? $open : 'order.return_over', $language, ['day' => self::day(BusinessDay::fromDate($window['ends_on'])->start, $language)]),
        };
    }

    private static function products(Cart $order, string $language): string
    {
        return $order->productCarts->map(fn (ProductCart $line): string => CustomerOrders::nameOf($line, $language).($line->count > 1 ? " ($line->count)" : ''))
            ->implode(Sentences::say('order.and', $language));
    }

    /** «27 كانون الأول 2026», as on the site and in the emails. */
    private static function day(DateTimeInterface $moment, string $language): string
    {
        return BusinessDay::containing($moment)->start->locale($language === 'ar' ? 'ar_SY' : 'en')->isoFormat('D MMMM YYYY');
    }
}
