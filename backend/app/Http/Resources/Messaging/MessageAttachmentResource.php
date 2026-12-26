<?php

namespace App\Http\Resources\Messaging;

use App\Http\Resources\ApiResource;
use App\Models\ConversationMessageAttachment;
use Illuminate\Http\Request;

/** @mixin ConversationMessageAttachment */
class MessageAttachmentResource extends ApiResource
{
    /** @param string $conversationAddress where the reader opens the conversation, which has the file below it */
    public function __construct(ConversationMessageAttachment $attachment, private readonly string $conversationAddress)
    {
        parent::__construct($attachment);
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'original_name' => $this->original_name,
            'mime_type' => $this->mime_type,
            'size_bytes' => $this->size_bytes,
            'url' => $this->conversationAddress.'/attachments/'.$this->id,
        ];
    }
}
