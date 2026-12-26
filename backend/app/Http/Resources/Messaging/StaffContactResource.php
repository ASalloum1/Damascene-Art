<?php

namespace App\Http\Resources\Messaging;

use App\Http\Resources\ApiResource;
use App\Models\User;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin User */
class StaffContactResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'full_name' => ApiPresenter::fullName($this->first_name, $this->last_name) ?: $this->email,
            'email' => $this->email,
            'role' => $this->type,
            'store_name' => $this->storeManager?->store?->name,
        ];
    }
}
