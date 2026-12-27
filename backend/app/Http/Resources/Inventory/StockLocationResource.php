<?php

namespace App\Http\Resources\Inventory;

use App\Http\Resources\ApiResource;
use App\Models\Store;
use Illuminate\Http\Request;

/** @mixin Store */
class StockLocationResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'kind' => $this->kind,
            'system_key' => $this->system_key,
        ];
    }
}
