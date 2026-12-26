<?php

namespace App\Http\Requests\SpecialRequests;

use Illuminate\Foundation\Http\FormRequest;

class StopOrderRequest extends FormRequest
{
    /** The longest rejection reason, closing note or cancellation reason (the board's textarea limit). */
    public const NOTE_MAX = 300;

    public function rules(): array
    {
        return [
            'reason' => ['nullable', 'string', 'max:'.self::NOTE_MAX],
        ];
    }
}
