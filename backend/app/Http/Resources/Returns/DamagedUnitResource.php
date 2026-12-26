<?php

namespace App\Http\Resources\Returns;

use App\Http\Resources\Accounts\UserRefResource;
use App\Http\Resources\ApiResource;
use App\Models\DamagedInventoryUnit;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin DamagedInventoryUnit */
class DamagedUnitResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'product_id' => $this->product_id === null ? null : (int) $this->product_id,
            'product_name' => $this->product_name,
            'product_image' => $this->product_image,
            'unit_amount' => (float) $this->unit_amount,
            'classification_reason' => $this->classification_reason,
            'status' => $this->status,
            'classified_by' => $this->classifiedBy ? UserRefResource::make($this->classifiedBy)->resolve() : null,
            'classified_store' => ApiPresenter::storeRef($this->classifiedStore),
            'current_store' => ApiPresenter::storeRef($this->currentStore),
            'repair_received_by' => $this->repairReceivedBy ? UserRefResource::make($this->repairReceivedBy)->resolve() : null,
            'repair_received_store' => ApiPresenter::storeRef($this->repairReceivedStore),
            'repair_received_at' => $this->repair_received_at?->toISOString(),
            'repair_note' => $this->repair_note,
            'released_to_stock_at' => $this->released_to_stock_at?->toISOString(),
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
