<?php

namespace App\Http\Resources\Expenses;

use App\Http\Resources\ApiResource;
use App\Models\VendorInvoice;
use App\Models\VendorInvoiceDiscount;
use App\Models\VendorInvoiceNote;
use App\Models\VendorInvoicePayment;
use App\Support\ApiPresenter;
use App\Support\Money;
use Illuminate\Http\Request;

/** @mixin VendorInvoice */
class VendorInvoiceResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        $paidCents = $this->payments->sum(fn (VendorInvoicePayment $payment): int => Money::nearestCents($payment->amount));
        $discountCents = $this->discounts->sum(fn ($discount): int => Money::nearestCents($discount->amount));

        return [
            'id' => $this->id,
            'invoice_number' => 'F-'.str_pad((string) $this->id, 6, '0', STR_PAD_LEFT),
            'store' => ApiPresenter::storeRef($this->store),
            'vendor' => ['id' => $this->vendor->id, 'name' => $this->vendor->name],
            'total_amount' => (float) $this->total_amount,
            'paid_amount' => Money::dollars($paidCents),
            'discount_amount' => Money::dollars($discountCents),
            'remaining_amount' => Money::dollars(max(0, Money::nearestCents($this->total_amount) - $paidCents - $discountCents)),
            'status' => $this->status,
            'hold_reason' => $this->hold_reason,
            'status_changes' => $this->statusChanges->map(fn ($change): array => [
                'id' => $change->id,
                'changed_by_user_id' => $change->changed_by_user_id,
                'status_before' => $change->status_before,
                'status_after' => $change->status_after,
                'hold_reason_before' => $change->hold_reason_before,
                'hold_reason_after' => $change->hold_reason_after,
                'changed_at' => $change->changed_at?->toIso8601String(),
            ])->all(),
            'received_at' => $this->received_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'payments' => $this->payments->map(fn (VendorInvoicePayment $payment): array => VendorPaymentResource::make($payment)->resolve())->all(),
            'notes' => $this->notes->map(fn (VendorInvoiceNote $note): array => InvoiceNoteResource::make($note)->resolve())->all(),
            'discounts' => $this->discounts->map(fn (VendorInvoiceDiscount $discount): array => InvoiceDiscountResource::make($discount)->resolve())->all(),
        ];
    }
}
