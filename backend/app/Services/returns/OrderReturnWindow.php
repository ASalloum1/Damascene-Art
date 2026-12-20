<?php

namespace App\Services\returns;

use App\Models\Cart;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use App\Support\DomesticDelivery;
use App\Support\ReturnWindow;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Validation\ValidationException;

/**
 * The 3-day return window of a delivered online order (#297, #193 item 10). It starts at the
 * delivery (`completed_at`); an order delivered before delivery dates were saved starts at its
 * last update, as reviews did (#297 spec). Callers read it before any save on the order.
 */
final class OrderReturnWindow
{
    private function __construct() {}

    /** @return array{ends_at: string, ends_on: string, open: bool}|null  only for a domestic delivery */
    public static function summary(Cart $order): ?array
    {
        if (ApiPresenter::normalizeOrderStatus($order->status) !== 'completed' || ! DomesticDelivery::includes($order)) {
            return null;
        }

        $endsAt = self::endsAt($order);

        return [
            'ends_at' => $endsAt->toIso8601ZuluString(),
            'ends_on' => $endsAt->setTimezone(BusinessDay::timezone())->toDateString(),
            'open' => ReturnWindow::isOpen(self::start($order)),
        ];
    }

    /** A branch promise can extend a domestic window only. Check it after the deadline, if needed. */
    public static function assertOpen(Cart $order, ?Closure $onlyPromises = null): void
    {
        DomesticDelivery::assertEligible($order);
        if (ReturnWindow::isOpen(self::start($order)) || ($onlyPromises && $onlyPromises())) {
            return;
        }

        $endsAt = self::endsAt($order);
        $endsOn = $endsAt->setTimezone(BusinessDay::timezone())->toDateString();
        $message = "The 3-day return period for this order ended on {$endsOn}.";
        $exception = ValidationException::withMessages(['return_window' => $message]);
        $exception->response = response()->json([
            'message' => $message,
            'errors' => ['return_window' => [$message]],
            'return_window' => ['ends_at' => $endsAt->toIso8601ZuluString(), 'ends_on' => $endsOn],
        ], 422);

        throw $exception;
    }

    private static function start(Cart $order): CarbonImmutable
    {
        return CarbonImmutable::instance($order->completed_at ?? $order->updated_at);
    }

    private static function endsAt(Cart $order): CarbonImmutable
    {
        return ReturnWindow::endsAt(self::start($order));
    }
}
