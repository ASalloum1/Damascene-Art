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
            /** How many pieces the page showed. Another number than now: a colleague reported some of them meanwhile. */
            'out_of' => ['sometimes', 'integer', 'min:1'],
            /** Required with a number: the same press sent twice reports the pieces once. */
            'idempotency_key' => ['required_with:quantity', 'string', 'max:120'],
        ];
    }

    /** @return array{?string, ?int, ?string, ?int} the arguments of `reportShortage()` after the person */
    public function shortage(): array
    {
        $number = fn (string $field): ?int => $this->validated($field) === null ? null : (int) $this->validated($field);

        return [$this->validated('note'), $number('quantity'), $this->validated('idempotency_key'), $number('out_of')];
    }
}
