<?php

namespace App\Http\Resources\Accounts;

use App\Http\Resources\ApiResource;
use App\Models\User;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin User */
class CustomerProfileResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'full_name' => ApiPresenter::fullName($this->first_name, $this->last_name),
            'email' => $this->email,
            // Read once for a person whose answer has many orders. `OneTimeLink::pendingEmail()` asks anew.
            'pending_email' => $this->emailChangeLink?->isUsable() ? $this->emailChangeLink->email : null,
            'phone' => $this->phone,
            'address' => $this->address,
            'type' => $this->type,
            'status' => ApiPresenter::normalizeUserStatus($this->status),
            'status_label' => ApiPresenter::userStatusLabel($this->status),
            'registered_at' => $this->created_at,
            'last_active_at' => $this->last_active_at,
        ];
    }
}
