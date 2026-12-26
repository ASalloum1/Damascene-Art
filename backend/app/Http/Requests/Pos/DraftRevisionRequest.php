<?php

namespace App\Http\Requests\Pos;

/** A request that acts on the sale as the tab last saw it. */
class DraftRevisionRequest extends DraftTabRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'revision' => ['required', 'integer', 'min:0'],
        ];
    }
}
