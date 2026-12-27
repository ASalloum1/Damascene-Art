<?php

namespace App\Http\Resources\Accounts;

use App\Http\Resources\ApiResource;
use App\Models\User;
use Illuminate\Http\Request;

/** @mixin User */
class UserRefResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return ['id' => (int) $this->id, 'name' => trim($this->first_name.' '.$this->last_name)];
    }
}
