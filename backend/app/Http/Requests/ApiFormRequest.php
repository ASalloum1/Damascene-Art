<?php

namespace App\Http\Requests;

use App\Http\RequestFailure;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;
use Throwable;

abstract class ApiFormRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** A check that breaks, such as a lookup in a busy database, is answered and logged like a failure in the route. */
    public function validateResolved(): void
    {
        try {
            parent::validateResolved();
        } catch (HttpResponseException $refusal) {
            throw $refusal;
        } catch (Throwable $exception) {
            throw new HttpResponseException(RequestFailure::answer($exception, 'Unable to check the request right now.', static::class));
        }
    }

    protected function failedValidation(Validator $validator): void
    {
        throw new HttpResponseException(response()->json([
            'message' => 'Validation failed.',
            'errors' => $validator->errors(),
            ...($validator->errors()->has('max_quantity_per_order')
                ? ['global_order_limit' => config('cart.max_quantity_per_order')]
                : []),
        ], 422));
    }
}
