<?php

namespace App\Http\Requests\OnlineManagers;

use App\Http\Requests\ApiFormRequest;

class ReplaceAllocationRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'source_store_id' => ['required', 'integer', 'min:1'],
        ];
    }
}
