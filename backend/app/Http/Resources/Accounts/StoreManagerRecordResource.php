<?php

namespace App\Http\Resources\Accounts;

use App\Http\Resources\ApiResource;
use App\Models\StoreManager;
use Illuminate\Http\Request;

/**
 * A store manager whose account was just made.
 *
 * @mixin StoreManager
 */
class StoreManagerRecordResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'user_id' => $this->user_id,
            'status' => $this->status,
            'updated_at' => $this->updated_at,
            'created_at' => $this->created_at,
            'id' => $this->id,
            'user' => UserRecordResource::make($this->user)->resolve(),
        ];
    }
}
