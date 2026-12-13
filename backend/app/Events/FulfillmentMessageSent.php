<?php

namespace App\Events;

use App\Services\messaging\BroadcastChannelGrantService;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Announces a new fulfillment task message to the staff who can open the task. The payload holds
 * ids only: each listener reloads its own access-scoped thread list (#243, ADR 0015).
 */
class FulfillmentMessageSent implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public readonly int $allocationId,
        public readonly int $messageId,
    ) {}

    /**
     * @return array<int, PrivateChannel>
     */
    public function broadcastOn(): array
    {
        return app(BroadcastChannelGrantService::class)->fulfillmentMessageChannels($this->allocationId);
    }

    public function broadcastAs(): string
    {
        return 'fulfillment.message.sent';
    }

    /**
     * @return array<string, int>
     */
    public function broadcastWith(): array
    {
        return [
            'allocation_id' => $this->allocationId,
            'message_id' => $this->messageId,
        ];
    }
}
