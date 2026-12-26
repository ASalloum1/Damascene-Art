<?php

namespace App\Http\Resources\Messaging;

use App\Http\Resources\ApiResource;
use App\Models\Conversation;
use App\Models\ConversationMessage;
use App\Models\ConversationMessageAttachment;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/**
 * Staff-visible message payload: retains actual internal sender identity.
 *
 * @mixin ConversationMessage
 */
class StaffSupportMessageResource extends ApiResource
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
        $sender = $this->sender;

        return [
            'id' => $this->id,
            'conversation_id' => $this->conversation->id,
            'sender_user_id' => $this->sender_user_id,
            'sender_role' => $isCustomerSender ? 'customer' : 'support_team',
            'sender' => $sender ? [
                'id' => $sender->id,
                'full_name' => ApiPresenter::fullName($sender->first_name, $sender->last_name) ?: $sender->email,
                'email' => $sender->email,
                'role' => $sender->type,
            ] : null,
            'body' => $this->body,
            'attachments' => $this->attachments
                ->map(fn (ConversationMessageAttachment $attachment): array => MessageAttachmentResource::make($attachment, '/api/staff/support-conversations/'.$this->conversation->id)->resolve())
                ->values()
                ->all(),
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
