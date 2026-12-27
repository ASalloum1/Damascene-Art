<?php

namespace App\Services\messaging;

use App\Events\FulfillmentStatusChanged;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Tells the staff following an order that a fulfillment task on it changed (#243, owner decision
 * 16.19), after the change committed: the branch task cards, the Admin warehouse view and the
 * online order page reload. A broadcast failure never undoes the change; the pages show it on
 * their next load.
 */
class FulfillmentStatusAnnouncer
{
    /** @param  string  $caller  the calling method, for the error log */
    public function announce(int $orderId, string $caller): void
    {
        DB::afterCommit(function () use ($orderId, $caller): void {
            try {
                broadcast(new FulfillmentStatusChanged($orderId));
            } catch (Throwable $exception) {
                Log::error($caller.': failed to broadcast fulfillment status event', [
                    'order_id' => $orderId,
                    'exception_class' => $exception::class,
                    'file' => $exception->getFile(),
                    'line' => $exception->getLine(),
                ]);
            }
        });
    }
}
