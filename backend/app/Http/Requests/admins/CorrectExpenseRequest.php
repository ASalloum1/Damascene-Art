<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Http\Requests\ReceiveRefusedParcelRequest;
use App\Models\StoreExpense;
use App\Support\Money;
use Illuminate\Http\Exceptions\HttpResponseException;

class CorrectExpenseRequest extends ApiFormRequest
{
    private ?StoreExpense $record = null;

    /** The expense in the address, or a 404 before any field is checked. */
    public function expense(): StoreExpense
    {
        return $this->record ??= StoreExpense::active()->find((int) $this->route('expense'))
            ?? throw new HttpResponseException(response()->json(['message' => 'Resource not found.'], 404));
    }

    public function rules(): array
    {
        $expense = $this->expense();

        return [
            'description' => ['required', 'string', 'max:255'],
            'category' => ['required', 'in:supplies,staff,transport,misc'],
            'amount' => $expense->cart_id !== null
                ? ReceiveRefusedParcelRequest::courierPaidRules()
                : ['required', 'numeric', 'min:0.01', 'max:'.Money::MAX, 'decimal:0,2'],
            'reason' => ['required', 'string', 'max:10000'],
        ];
    }
}
