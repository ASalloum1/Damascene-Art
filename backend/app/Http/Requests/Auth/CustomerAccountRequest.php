<?php

namespace App\Http\Requests\Auth;

use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

/**
 * What sign-up and a new password from an emailed link share: the refused fields, and rules that
 * other account forms take from here.
 */
abstract class CustomerAccountRequest extends FormRequest
{
    /** PHP refuses to hash a password with a NUL byte, and PostgreSQL text cannot hold one. */
    public const NO_NUL_BYTE = 'not_regex:/\x00/';

    /** No rule says whether the address has an account: the answer must not tell (ADR 0055). */
    public const EMAIL = ['required', 'string', self::NO_NUL_BYTE, 'email', 'max:255'];

    public const NEW_PASSWORD = ['required', 'string', self::NO_NUL_BYTE, 'min:8', 'confirmed'];

    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ['password.confirmed' => 'The password confirmation does not match.'];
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
