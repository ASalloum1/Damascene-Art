<?php

namespace App\Http\Requests;

use App\Support\AiPhoto;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

class MarketingSceneDraftRequest extends FormRequest
{
    /** Staff `/marketing` image errors, with the codes MarketingScenePage maps to its own copy. */
    private const IMAGE_ERRORS = [
        'required' => ['scene.image_format_invalid', 'يرجى اختيار صورة.'],
        'file' => ['scene.image_format_invalid', 'تعذّر رفع الصورة. تأكد أن حجمها لا يتجاوز 10 ميجابايت.'],
        'uploaded' => ['scene.image_too_large', 'تعذّر رفع الصورة. تأكد أن حجمها لا يتجاوز 10 ميجابايت.'],
        'mimes' => ['scene.image_format_invalid', 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.'],
        'mimetypes' => ['scene.image_format_invalid', 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.'],
        'max' => ['scene.image_too_large', 'حجم الصورة يتجاوز 10 ميجابايت.'],
    ];

    /** A store manager drafts no scene for a saved card. */
    public function authorize(): bool
    {
        $type = $this->user()?->type;

        return in_array($type, ['admin', 'online-manager', 'store-manager'], true)
            && ! ($type === 'store-manager' && $this->filled('product_id'));
    }

    protected function failedAuthorization(): never
    {
        abort(403);
    }

    public function rules(): array
    {
        return [
            'product_id' => ['nullable', 'integer', 'exists:products,id'],
            'theme_id' => ['required', 'string', 'max:100'],
            'image' => ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:'.AiPhoto::MAX_KILOBYTES],
        ];
    }

    public function messages(): array
    {
        return collect(self::IMAGE_ERRORS)->mapWithKeys(fn (array $error, string $rule): array => ['image.'.$rule => $error[1]])->all();
    }

    protected function failedValidation(Validator $validator): void
    {
        $imageRule = strtolower((string) array_key_first($validator->failed()['image'] ?? []));

        throw new HttpResponseException(response()->json([
            'message' => $validator->errors()->first(),
            'error_code' => self::IMAGE_ERRORS[$imageRule][0] ?? 'validation_failed',
            'errors' => $validator->errors(),
        ], 422));
    }
}
