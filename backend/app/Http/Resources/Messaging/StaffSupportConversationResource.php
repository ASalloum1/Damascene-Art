<?php

namespace App\Http\Resources\Messaging;

use App\Http\Resources\ApiResource;
use App\Models\Conversation;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin Conversation */
class StaffSupportConversationResource extends ApiResource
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
        $customerUser = $this->customerUser;
        $claimedBy = $this->claimedBy;

        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'subject' => $this->subject ?: 'محادثة دعم',
            'status' => $this->status,
            'linked_record' => $this->linkedRecord,
            'customer' => $customerUser ? [
                'id' => $customerUser->id,
                'full_name' => ApiPresenter::fullName($customerUser->first_name, $customerUser->last_name) ?: $customerUser->email,
                'email' => $customerUser->email,
                'phone' => $customerUser->phone,
            ] : null,
            'claimed_by' => $claimedBy ? [
                'id' => $claimedBy->id,
                'full_name' => ApiPresenter::fullName($claimedBy->first_name, $claimedBy->last_name) ?: $claimedBy->email,
                'role' => $claimedBy->type,
            ] : null,
            'claimed_at' => $this->claimed_at?->toISOString(),
            'closed_at' => $this->closed_at?->toISOString(),
            'last_message_at' => $this->last_message_at?->toISOString(),
            'unread_count' => $this->unreadCount,
            'last_read_message_id' => $this->lastReadMessageId,
            'last_message' => $latestMessage ? StaffSupportMessageResource::make($latestMessage, $this->resource)->resolve() : null,
        ];
    }
}
