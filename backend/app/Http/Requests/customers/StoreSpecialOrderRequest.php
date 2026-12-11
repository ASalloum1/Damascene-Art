<?php

namespace App\Http\Requests\customers;

use App\Models\Product;
use App\Models\SpecialOrder;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Validation\Rule;

/**
 * A custom order («طلب مخصص») from the stepped form (#258): product lines, a budget
 * and an optional reference photo. The wholesale request («طلب جملة») joins in #259.
 */
class StoreSpecialOrderRequest extends FormRequest
{
    public const MAX_LINES = 20;

    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'type' => ['required', 'string', Rule::in([SpecialOrder::TYPE_CUSTOM])],
            'lines' => ['required', 'array', 'min:1', 'max:'.self::MAX_LINES],
            // Null is «أخرى»; a product must be one customers can see.
            'lines.*.product_id' => ['nullable', 'integer', $this->visibleProduct()],
            'lines.*.quantity' => ['required', 'integer', 'min:1', 'max:99999'],
            'lines.*.description' => ['nullable', 'string', 'max:2000', 'required_without:lines.*.product_id'],
            'budget' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            // Reference image, sent as multipart/form-data. 10 MB like the other
            // customer photos; php/uploads.ini lets PHP accept it.
            'photo' => ['nullable', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:10240'],
        ];
    }

    private function visibleProduct(): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail): void {
            $visible = Product::query()
                ->customerVisible()
                ->where('online_hidden', false)
                ->whereKey($value)
                ->exists();
            if (! $visible) {
                $fail('The selected product is not available.');
            }
        };
    }

    protected function failedValidation(Validator $validator): void
    {
        throw new HttpResponseException(response()->json([
            'message' => 'Validation failed.',
            'errors' => $validator->errors(),
        ], 422));
    }
}
