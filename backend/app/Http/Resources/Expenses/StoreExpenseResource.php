<?php

namespace App\Http\Resources\Expenses;

use App\Http\Resources\ApiResource;
use App\Models\OrderRefusal;
use App\Models\StoreExpense;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin StoreExpense */
class StoreExpenseResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'expense_number' => 'M-'.str_pad((string) $this->id, 6, '0', STR_PAD_LEFT),
            'order_number' => $this->orderNumber(),
            'courier_paid_max' => $this->cart_id === null ? null : OrderRefusal::COURIER_PAID_MAX,
            'store' => ApiPresenter::storeRef($this->store),
            'description' => $this->description,
            'category' => $this->category,
            'amount' => (float) $this->amount,
            'paid_at' => $this->paid_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
            'corrections' => $this->corrections->map(fn ($correction): array => [
                'id' => $correction->id,
                'corrected_by_user_id' => $correction->corrected_by_user_id,
                'corrected_by_name' => ApiPresenter::nameOrEmail($correction->correctedBy),
                'reason' => $correction->reason,
                'description_before' => $correction->description_before,
                'description_after' => $correction->description_after,
                'category_before' => $correction->category_before,
                'category_after' => $correction->category_after,
                'amount_before' => (float) $correction->amount_before,
                'amount_after' => (float) $correction->amount_after,
                'corrected_at' => $correction->corrected_at?->toIso8601String(),
            ])->all(),
        ];
    }
}
