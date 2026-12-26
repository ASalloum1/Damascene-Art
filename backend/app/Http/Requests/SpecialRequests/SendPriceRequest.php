<?php

namespace App\Http\Requests\SpecialRequests;

use App\Support\SupportConversationRules;
use Illuminate\Foundation\Http\FormRequest;

class SendPriceRequest extends FormRequest
{
    /** A USD amount: the agreed price or the collected amount. Fits decimal(12,2). */
    public const MONEY = ['numeric', 'gt:0', 'decimal:0,2', 'max:9999999999.99'];

    public function rules(): array
    {
        return [
            'price' => ['required', ...self::MONEY],
            'message' => ['nullable', 'string', 'max:'.SupportConversationRules::BODY_MAX],
        ];
    }
}
