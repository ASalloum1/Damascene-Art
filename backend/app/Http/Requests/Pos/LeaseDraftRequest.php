<?php

namespace App\Http\Requests\Pos;

class LeaseDraftRequest extends DraftTabRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'realtime_ready' => ['sometimes', 'boolean'],
        ];
    }
}
