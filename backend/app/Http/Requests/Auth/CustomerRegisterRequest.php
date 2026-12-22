<?php

namespace App\Http\Requests\Auth;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

class CustomerRegisterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $name = trim((string) $this->input('name', ''));

        if ($name === '') {
            return;
        }

        $nameParts = preg_split('/\s+/', $name, 2) ?: [];

        $this->merge([
            'first_name' => $this->input('first_name', $nameParts[0] ?? ''),
            'last_name' => $this->input('last_name', $nameParts[1] ?? ''),
        ]);
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'first_name' => ['required', 'string', 'max:255'],
            'last_name' => ['required', 'string', 'max:255'],
            'phone' => ['required', 'string', 'max:255'],
            // No uniqueness rule: the answer must not tell who has an account (ADR 0055).
            'email' => ['required', 'string', 'email', 'max:255'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'address' => ['required', 'string'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'first_name.required' => 'The first name field is required.',
            'last_name.required' => 'The last name field is required.',
            'phone.required' => 'The phone field is required.',
            'address.required' => 'The address field is required.',
            'password.confirmed' => 'The password confirmation does not match.',
        ];
    }

    /**
     * The code each refused field answers with, by rule, first match wins (#243, 16.4).
     * A too long email is named so even when it is malformed too.
     *
     * @var array<string, string>
     */
    private const RULE_CODES = [
        'Required' => 'required',
        'Max' => 'too_long',
        'Min' => 'too_short',
        'Email' => 'invalid',
        'String' => 'invalid',
        'Confirmed' => 'mismatch',
    ];

    protected function failedValidation(Validator $validator): void
    {
        $codes = [];
        foreach ($validator->failed() as $field => $rules) {
            $code = 'invalid';
            foreach (self::RULE_CODES as $rule => $ruleCode) {
                if (array_key_exists($rule, $rules)) {
                    $code = $ruleCode;
                    break;
                }
            }
            $codes[$field] = $code;
        }

        throw new HttpResponseException(response()->json([
            'message' => 'Validation failed.',
            'errors' => $validator->errors(),
            'error_codes' => $codes,
        ], 422));
    }
}
