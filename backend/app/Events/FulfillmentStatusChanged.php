<?php

namespace App\Events;

use App\Services\messaging\BroadcastChannelGrantService;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Announces that a fulfillment task on an order changed status, so the branch task cards, the
 * Admin warehouse view and the online order page update without a refresh (#243, owner decision
 * 16.19). The payload holds the order id only: each listener reloads its own access-scoped list.
 */
class FulfillmentStatusChanged implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(public readonly int $orderId) {}

    /**
     * @return array<int, PrivateChannel>
     */
    public function broadcastOn(): array
    {
        return app(BroadcastChannelGrantService::class)->fulfillmentStatusChannels($this->orderId);
    }

    public function broadcastAs(): string
    {
        return 'fulfillment.status.changed';
    }

    /**
     * @return array<string, int>
     */
    public function broadcastWith(): array
    {
        return ['order_id' => $this->orderId];
    }
}
