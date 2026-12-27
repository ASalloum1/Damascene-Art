<?php

namespace App\Http\Resources\Messages;

use App\Http\Resources\ApiResource;
use App\Models\ContactUs;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin ContactUs */
class ContactMessageResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        $customerName = ApiPresenter::fullName($this->customer?->user?->first_name, $this->customer?->user?->last_name);

        return [
            'id' => $this->id,
            'kind' => 'contact',
            'type_key' => 'inquiry',
            'type' => ApiPresenter::messageTypeLabel('inquiry'),
            'sender' => $customerName ?: 'عميل',
            'subject' => $this->subject ?: 'بدون عنوان',
            'preview' => $this->message ?: $this->description,
            'store_id' => $this->store_id,
            'store' => $this->store?->name,
            'status' => ApiPresenter::normalizeMessageStatus($this->status),
            'status_label' => ApiPresenter::messageStatusLabel($this->status),
            'unread' => ! (bool) $this->is_read,
            'urgent' => false,
            'reply' => $this->reply,
            'date' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
