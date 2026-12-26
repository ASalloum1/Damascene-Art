<?php

namespace App\Events;

use App\Models\User;
use App\Services\messaging\BroadcastChannelGrantService;
use App\Support\RestorationStatus;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * Tells the open pages of a picture's owner that its state changed (#414). It goes to that customer's
 * signed-in sessions alone and holds nothing of the picture: the page reads the rest itself.
 */
class RestorationUpdated implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets;

    public function __construct(
        private readonly User $owner,
        public readonly int $id,
        public readonly RestorationStatus $status,
    ) {}

    /** @return array<int, PrivateChannel> */
    public function broadcastOn(): array
    {
        return array_map(
            fn (string $name): PrivateChannel => new PrivateChannel($name),
            app(BroadcastChannelGrantService::class)->notificationChannelsForUser($this->owner),
        );
    }

    public function broadcastAs(): string
    {
        return 'restoration.updated';
    }

    /** @return array{id: int, status: string} */
    public function broadcastWith(): array
    {
        return ['id' => $this->id, 'status' => $this->status->value];
    }
}
