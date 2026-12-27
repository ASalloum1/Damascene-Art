<?php

namespace App\Http\Resources\Treasury;

use App\Http\Resources\ApiResource;
use App\Models\Store;
use Illuminate\Http\Request;

/** @mixin Store */
class CashSiteResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'kind' => $this->system_key === 'online-store' ? 'online' : 'physical',
            'cash_type' => $this->system_key === 'online-store' ? 'cod' : 'cash',
        ];
    }
}
