<?php

namespace App\Http\Resources\Accounts;

use App\Http\Resources\ApiResource;
use App\Models\User;
use Illuminate\Http\Request;

/**
 * An account with the columns of its table, without the ones for signing in.
 *
 * @mixin User
 */
class UserRecordResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'phone' => $this->phone,
            'email' => $this->email,
            'address' => $this->address,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
            'type' => $this->type,
            'status' => $this->status,
            'last_active_at' => $this->last_active_at,
            'profile_photo_path' => $this->profile_photo_path,
            'activated_at' => $this->activated_at,
        ];
    }
}
