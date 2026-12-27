<?php

namespace App\Http\Requests\OnlineManagers;

use App\Http\Requests\ApiFormRequest;
use App\Models\OrderRefusal;
use Illuminate\Validation\Rule;

class RefuseOrderRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'reason' => ['required', 'string', Rule::in(OrderRefusal::REASONS)],
            'note' => ['nullable', 'string', 'max:1000'],
            'destination_store_id' => ['required', 'integer'],
        ];
    }
}
