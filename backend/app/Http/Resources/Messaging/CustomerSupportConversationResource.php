<?php

namespace App\Http\Resources\Messaging;

use App\Http\Resources\ApiResource;
use App\Models\Conversation;
use App\Services\messaging\SupportConversationService;
use Illuminate\Http\Request;

/** @mixin Conversation */
class CustomerSupportConversationResource extends ApiResource
{
    /** @param array<string, mixed>|null $linkedRecord as SupportConversationService::presentLinkedRecord() writes it */
    public function __construct(
        Conversation $conversation,
        private readonly ?array $linkedRecord,
        private readonly int $unreadCount,
        private readonly ?int $lastReadMessageId,
    ) {
        parent::__construct($conversation);
    }

    public function toArray(Request $request): array
    {
        $latestMessage = $this->latestMessage;

        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'subject' => $this->subject ?: 'محادثة دعم',
            'status' => $this->status,
            'linked_record' => $this->linkedRecord,
            'last_message_at' => $this->last_message_at?->toISOString(),
            'unread_count' => $this->unreadCount,
            'last_read_message_id' => $this->lastReadMessageId,
            'support_identity' => [
                'ar' => SupportConversationService::SUPPORT_TEAM_AR,
                'en' => SupportConversationService::SUPPORT_TEAM_EN,
            ],
            'last_message' => $latestMessage ? CustomerSupportMessageResource::make($latestMessage, $this->resource)->resolve() : null,
        ];
    }
}
