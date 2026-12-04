<?php

namespace App\Events;

use App\Services\messaging\BroadcastChannelGrantService;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class CustomerSupportInboxUpdated implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public readonly int $customerUserId,
        public readonly int $conversationId,
        public readonly string $eventType,
    ) {}

    /**
     * @return array<int, PrivateChannel>
     */
    public function broadcastOn(): array
    {
        return app(BroadcastChannelGrantService::class)->customerSupportInboxChannels($this->customerUserId);
    }

    public function broadcastAs(): string
    {
        return 'customer.support.inbox.updated';
    }

    /**
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        return [
            'conversation_id' => $this->conversationId,
            'event' => $this->eventType,
        ];
    }
}
