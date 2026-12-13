<?php

use App\Models\ConversationParticipant;
use App\Models\User;
use App\Services\Auth\PortalActorAccess;
use App\Services\messaging\BroadcastChannelGrantService;
use App\Services\messaging\SupportConversationService;
use Illuminate\Support\Facades\Broadcast;

Broadcast::channel('App.Models.User.{id}.{channelKey}', function (User $user, int $id, string $channelKey): bool {
    $expectedScope = $user->type === 'customers' ? 'customer' : 'staff';

    return (int) $user->id === $id
        && app(BroadcastChannelGrantService::class)->matchesCurrentRequest(request(), $user, $expectedScope, $channelKey);
});

Broadcast::channel('internal-conversations.{conversationId}.{channelKey}', function (User $user, int $conversationId, string $channelKey): bool {
    if (! in_array($user->type, ['admin', 'store-manager', 'online-manager'], true)) {
        return false;
    }

    if (! app(BroadcastChannelGrantService::class)->matchesCurrentRequest(request(), $user, 'staff', $channelKey)) {
        return false;
    }

    return ConversationParticipant::query()
        ->where('conversation_id', $conversationId)
        ->where('user_id', $user->id)
        ->exists();
});

Broadcast::channel('support-conversations.{conversationId}.{channelKey}', function (User $user, int $conversationId, string $channelKey): bool {
    $expectedScope = $user->type === 'customers' ? 'customer' : 'staff';
    if (! app(BroadcastChannelGrantService::class)->matchesCurrentRequest(request(), $user, $expectedScope, $channelKey)) {
        return false;
    }

    return app(SupportConversationService::class)->canAccessSupportChannel($user, $conversationId);
});

Broadcast::channel('support-inbox.{channelKey}', function (User $user, string $channelKey): bool {
    if (! app(BroadcastChannelGrantService::class)->matchesCurrentRequest(request(), $user, 'staff', $channelKey)) {
        return false;
    }

    return app(SupportConversationService::class)->isActiveSupportStaff($user);
});

Broadcast::channel('customer-support-inbox.{channelKey}', function (User $user, string $channelKey): bool {
    if ($user->type !== 'customers' || ! PortalActorAccess::isActive($user)) {
        return false;
    }

    return app(BroadcastChannelGrantService::class)->matchesCurrentRequest(request(), $user, 'customer', $channelKey);
});

Broadcast::channel('fulfillment-messages.{channelKey}', function (User $user, string $channelKey): bool {
    $grants = app(BroadcastChannelGrantService::class);
    if (! $grants->matchesCurrentRequest(request(), $user, 'staff', $channelKey)) {
        return false;
    }

    return $grants->canReceiveFulfillmentMessages($user);
});

// 16.19: fulfillment status changes, announced by order id to the same staff as task messages.
Broadcast::channel('fulfillment-status.{channelKey}', function (User $user, string $channelKey): bool {
    $grants = app(BroadcastChannelGrantService::class);
    if (! $grants->matchesCurrentRequest(request(), $user, 'staff', $channelKey)) {
        return false;
    }

    return $grants->canReceiveFulfillmentMessages($user);
});
