<?php

namespace App\Http\Requests\Orders;

use App\Http\Requests\ApiFormRequest;

class ReportShortageRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'note' => ['nullable', 'string', 'max:1000'],
            /** How many pieces are missing. All of the task when it is left out. */
            'quantity' => ['sometimes', 'integer', 'min:1'],
            /** Required with a number: the same press sent twice reports the pieces once. */
            'idempotency_key' => ['required_with:quantity', 'string', 'max:120'],
        ];
    }

    /** @return array{?string, ?int, ?string} the arguments of `reportShortage()` after the person */
    public function shortage(): array
    {
        $quantity = $this->validated('quantity');

        return [$this->validated('note'), $quantity === null ? null : (int) $quantity, $this->validated('idempotency_key')];
    }
}
