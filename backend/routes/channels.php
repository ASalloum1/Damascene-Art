<?php

use App\Models\ConversationParticipant;
use App\Models\User;
use App\Services\messaging\SupportConversationService;
use Illuminate\Support\Facades\Broadcast;

Broadcast::channel('App.Models.User.{id}', function (User $user, int $id): bool {
    return (int) $user->id === $id;
});

Broadcast::channel('internal-conversations.{conversationId}', function (User $user, int $conversationId): bool {
    if (! in_array($user->type, ['admin', 'store-manager', 'online-manager'], true)) {
        return false;
    }

    return ConversationParticipant::query()
        ->where('conversation_id', $conversationId)
        ->where('user_id', $user->id)
        ->exists();
});

Broadcast::channel('support-conversations.{conversationId}', function (User $user, int $conversationId): bool {
    return app(SupportConversationService::class)->canAccessSupportChannel($user, $conversationId);
});

Broadcast::channel('support-inbox', function (User $user): bool {
    return app(SupportConversationService::class)->isActiveSupportStaff($user);
});
