<?php

namespace App\Events;

use App\Services\messaging\BroadcastChannelGrantService;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;

class PosPhoneScanRequested implements ShouldBroadcastNow
{
    use Dispatchable;

    public function __construct(public readonly int $userId, public readonly string $sessionId, public readonly int $authVersion, public readonly int $scanId) {}

    public function broadcastOn(): array
    {
        $grants = app(BroadcastChannelGrantService::class);
        $key = $grants->deriveChannelKey('staff', $this->userId, $this->sessionId, $this->authVersion);

        return in_array($key, $grants->activeKeysForUsers([$this->userId], 'staff'), true)
            ? [new PrivateChannel("App.Models.User.{$this->userId}.{$key}")]
            : [];
    }

    public function broadcastAs(): string
    {
        return 'pos.phone.scan.requested';
    }

    public function broadcastWith(): array
    {
        return ['scan_id' => $this->scanId];
    }
}
