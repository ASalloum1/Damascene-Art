<?php

namespace App\Http\Resources\Stores;

use App\Http\Resources\ApiResource;
use App\Models\Store;
use Illuminate\Http\Request;

/** @mixin Store */
class StoreRefResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'kind' => $this->kind,
        ];
    }
}
