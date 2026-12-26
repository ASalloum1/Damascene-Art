<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Http\Requests\ReceiveRefusedParcelRequest;

class CorrectCourierPaymentRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'courier_paid' => ReceiveRefusedParcelRequest::courierPaidRules(),
            'reason' => ['required', 'string', 'max:10000'],
        ];
    }
}
