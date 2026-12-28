<?php

namespace App\Http\Requests\OnlineManagers;

use App\Http\Requests\ApiFormRequest;

class ReceiveAllocationRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            /** How many pieces were counted. All that were handed over when it is left out; the rest is followed up as missing. */
            'quantity' => ['sometimes', 'integer', 'min:1'],
        ];
    }

    public function quantity(): ?int
    {
        return $this->has('quantity') ? (int) $this->validated('quantity') : null;
    }
}
