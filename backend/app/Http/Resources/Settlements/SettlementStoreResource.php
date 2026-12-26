<?php

namespace App\Http\Resources\Settlements;

use App\Http\Resources\ApiResource;
use App\Models\Store;
use Illuminate\Http\Request;

/** @mixin Store */
class SettlementStoreResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return ['id' => $this->id, 'name' => $this->name];
    }
}
