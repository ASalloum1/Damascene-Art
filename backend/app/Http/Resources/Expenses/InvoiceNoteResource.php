<?php

namespace App\Http\Resources\Expenses;

use App\Http\Resources\ApiResource;
use App\Models\VendorInvoiceNote;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin VendorInvoiceNote */
class InvoiceNoteResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'body' => $this->body,
            'created_at' => $this->created_at?->toIso8601String(),
            'corrections' => $this->corrections->map(fn ($correction): array => [
                'id' => $correction->id,
                'corrected_by_user_id' => $correction->corrected_by_user_id,
                'corrected_by_name' => ApiPresenter::nameOrEmail($correction->correctedBy),
                'reason' => $correction->reason,
                'body_before' => $correction->body_before,
                'body_after' => $correction->body_after,
                'corrected_at' => $correction->corrected_at?->toIso8601String(),
            ])->all(),
        ];
    }
}
