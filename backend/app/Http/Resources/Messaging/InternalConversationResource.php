<?php

namespace App\Http\Resources\Messaging;

use App\Http\Resources\ApiResource;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\User;
use Illuminate\Http\Request;

/** @mixin Conversation */
class InternalConversationResource extends ApiResource
{
    /** @param User $reader the participant that this answers */
    public function __construct(Conversation $conversation, private readonly User $reader, private readonly int $unreadCount)
    {
        parent::__construct($conversation);
    }

    public function toArray(Request $request): array
    {
        $own = $this->participants->firstWhere('user_id', $this->reader->id);
        $peer = $this->participants->first(fn (ConversationParticipant $participant): bool => (int) $participant->user_id !== (int) $this->reader->id);

        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'status' => $this->status,
            'last_message_at' => $this->last_message_at?->toISOString(),
            'unread_count' => $this->unreadCount,
            'last_read_message_id' => $own?->last_read_message_id,
            'peer' => $peer?->user ? StaffContactResource::make($peer->user)->resolve() : null,
            'last_message' => $this->latestMessage ? InternalMessageResource::make($this->latestMessage, $this->id)->resolve() : null,
        ];
    }
}
