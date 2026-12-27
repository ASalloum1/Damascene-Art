<?php

namespace App\Http\Resources\Messaging;

use App\Http\Resources\ApiResource;
use App\Models\ConversationMessage;
use App\Models\ConversationMessageAttachment;
use Illuminate\Http\Request;

/** @mixin ConversationMessage */
class InternalMessageResource extends ApiResource
{
    public function __construct(
        ConversationMessage $message,
        private readonly int $conversationId,
    ) {
        parent::__construct($message);
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'conversation_id' => $this->conversationId,
            'sender_user_id' => $this->sender_user_id,
            'sender' => $this->sender ? StaffContactResource::make($this->sender)->resolve() : null,
            'body' => $this->body,
            'attachments' => $this->attachments
                ->map(fn (ConversationMessageAttachment $attachment): array => MessageAttachmentResource::make($attachment, '/api/staff/internal-conversations/'.$this->conversationId)->resolve())
                ->values()
                ->all(),
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
