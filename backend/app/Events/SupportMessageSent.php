<?php

namespace App\Events;

use App\Services\messaging\BroadcastChannelGrantService;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class SupportMessageSent implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    /**
     * @param  array<string, mixed>  $messagePayload  Customer-safe message payload (never contains internal staff PII).
     */
    public function __construct(
        public readonly int $conversationId,
        public readonly array $messagePayload,
        public readonly string $conversationStatus = 'open',
    ) {}

    /**
     * @return array<int, PrivateChannel>
     */
    public function broadcastOn(): array
    {
        return app(BroadcastChannelGrantService::class)->supportConversationChannels($this->conversationId);
    }

    public function broadcastAs(): string
    {
        return 'support.message.sent';
    }

    /**
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        return [
            'conversation_id' => $this->conversationId,
            'status' => $this->conversationStatus,
            'message' => $this->messagePayload,
        ];
    }
}
