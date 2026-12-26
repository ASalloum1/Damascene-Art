<?php

namespace App\Http\Resources\Expenses;

use App\Http\Resources\ApiResource;
use App\Models\VendorInvoiceDiscount;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin VendorInvoiceDiscount */
class InvoiceDiscountResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'amount' => (float) $this->amount,
            'reason' => $this->reason,
            'created_at' => $this->created_at?->toIso8601String(),
            'corrections' => $this->corrections->map(fn ($correction): array => [
                'id' => $correction->id,
                'corrected_by_user_id' => $correction->corrected_by_user_id,
                'corrected_by_name' => ApiPresenter::nameOrEmail($correction->correctedBy),
                'reason' => $correction->reason,
                'amount_before' => (float) $correction->amount_before,
                'amount_after' => (float) $correction->amount_after,
                'discount_reason_before' => $correction->discount_reason_before,
                'discount_reason_after' => $correction->discount_reason_after,
                'corrected_at' => $correction->corrected_at?->toIso8601String(),
            ])->all(),
        ];
    }
}
