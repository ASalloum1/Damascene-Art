<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use Illuminate\Contracts\Validation\ValidationRule;

class ApplyCouponRequest extends ApiFormRequest
{
    protected function prepareForValidation(): void
    {
        $code = $this->input('code')
            ?? $this->input('coupon_code')
            ?? $this->input('coupon_name');

        if (is_scalar($code)) {
            $this->merge([
                'code' => strtoupper(trim((string) $code)),
            ]);
        }
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'code' => ['required', 'string', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'code.required' => 'The coupon code field is required.',
        ];
    }
}
