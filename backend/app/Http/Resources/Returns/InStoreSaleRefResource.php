<?php

namespace App\Http\Resources\Returns;

use App\Http\Resources\ApiResource;
use App\Models\InStoreSale;
use App\Support\BusinessDay;
use Illuminate\Http\Request;

/** @mixin InStoreSale */
class InStoreSaleRefResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'sale_number' => $this->invoiceNumber(),
            'confirmed_at' => $this->confirmed_at->toIso8601String(),
            'timezone' => BusinessDay::timezone(),
            'total' => $this->total,
        ];
    }
}
