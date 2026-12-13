<?php

namespace App\Events;

use App\Services\messaging\BroadcastChannelGrantService;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class SupportConversationUpdated implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    /**
     * @param  array<string, mixed>  $summary  Minimal staff-inbox summary (no per-user unread counts).
     */
    public function __construct(
        public readonly int $conversationId,
        public readonly string $eventType,
        public readonly array $summary,
    ) {}

    /**
     * @return array<int, PrivateChannel>
     */
    public function broadcastOn(): array
    {
        return app(BroadcastChannelGrantService::class)->supportInboxChannels($this->conversationId);
    }

    public function broadcastAs(): string
    {
        return 'support.conversation.updated';
    }

    /**
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        return [
            'conversation_id' => $this->conversationId,
            'event' => $this->eventType,
            'summary' => $this->summary,
        ];
    }
}
