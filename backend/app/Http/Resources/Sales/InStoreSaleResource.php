<?php

namespace App\Http\Resources\Sales;

use App\Http\Resources\ApiResource;
use App\Http\Resources\Stores\ReceiptStoreResource;
use App\Models\InStoreSale;
use Illuminate\Http\Request;

/** @mixin InStoreSale */
class InStoreSaleResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'sale_number' => $this->invoiceNumber(),
            'store' => ReceiptStoreResource::make($this->store)->resolve(),
            'confirmed_by' => $this->confirmedBy?->first_name,
            'confirmed_at' => $this->confirmed_at?->toIso8601String(),
            'coupon_code' => $this->coupon_code,
            'coupon_discount' => (float) $this->coupon_discount,
            'subtotal' => (float) $this->subtotal,
            'total' => (float) $this->total,
            'items' => $this->items
                ->map(fn ($line): array => [
                    'product_id' => $line->product_id,
                    'product_name' => $line->product_name,
                    'quantity' => (int) $line->quantity,
                    'catalog_unit_price' => (float) $line->catalog_unit_price,
                    'unit_price' => (float) $line->unit_price,
                    'line_total' => (float) $line->line_total,
                ])
                ->values()
                ->all(),
        ];
    }
}
