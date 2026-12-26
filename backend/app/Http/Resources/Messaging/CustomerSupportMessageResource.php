<?php

namespace App\Http\Resources\Messaging;

use App\Http\Resources\ApiResource;
use App\Models\Conversation;
use App\Models\ConversationMessage;
use App\Models\ConversationMessageAttachment;
use App\Services\messaging\SupportConversationService;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * Customer-safe message payload: NEVER exposes internal staff user ID, name, or email.
 *
 * @mixin ConversationMessage
 */
class CustomerSupportMessageResource extends ApiResource
{
    public function __construct(
        ConversationMessage $message,
        private readonly Conversation $conversation,
    ) {
        parent::__construct($message);
    }

    public function toArray(Request $request): array
    {
        $isCustomerSender = (int) $this->sender_user_id === (int) $this->conversation->customer_user_id;

        return [
            'id' => $this->id,
            'conversation_id' => $this->conversation->id,
            'sender_role' => $isCustomerSender ? 'customer' : 'support_team',
            'sender_display_name' => $isCustomerSender
                ? (ApiPresenter::fullName($this->sender?->first_name, $this->sender?->last_name) ?: 'أنت')
                : SupportConversationService::SUPPORT_TEAM_AR,
            'sender_display_name_en' => $isCustomerSender
                ? (ApiPresenter::fullName($this->sender?->first_name, $this->sender?->last_name) ?: 'You')
                : SupportConversationService::SUPPORT_TEAM_EN,
            'body' => $this->body,
            'attachments' => $this->attachments
                ->map(fn (ConversationMessageAttachment $attachment): array => MessageAttachmentResource::make($attachment, '/api/customers/support-conversations/'.$this->conversation->id)->resolve())
                ->values()
                ->all(),
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
