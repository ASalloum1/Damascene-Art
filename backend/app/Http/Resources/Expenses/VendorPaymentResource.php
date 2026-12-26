<?php

namespace App\Http\Resources\Expenses;

use App\Http\Resources\ApiResource;
use App\Models\VendorInvoicePayment;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin VendorInvoicePayment */
class VendorPaymentResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'invoice_id' => $this->vendor_invoice_id,
            'amount' => (float) $this->amount,
            'note' => $this->note,
            'paid_at' => $this->paid_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'corrections' => $this->corrections->map(fn ($correction): array => [
                'id' => $correction->id,
                'corrected_by_user_id' => $correction->corrected_by_user_id,
                'corrected_by_name' => ApiPresenter::nameOrEmail($correction->correctedBy),
                'reason' => $correction->reason,
                'amount_before' => (float) $correction->amount_before,
                'amount_after' => (float) $correction->amount_after,
                'note_before' => $correction->note_before,
                'note_after' => $correction->note_after,
                'corrected_at' => $correction->corrected_at?->toIso8601String(),
            ])->all(),
        ];
    }
}
