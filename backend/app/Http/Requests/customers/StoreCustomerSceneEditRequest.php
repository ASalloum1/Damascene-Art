<?php

namespace App\Http\Requests\customers;

use App\Models\Product;
use App\Support\AiPhoto;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

/**
 * POST /api/scene/customer-edit, as sent by
 * frontend/customer-guest/src/api/sceneEditor.js (multipart/form-data).
 */
class StoreCustomerSceneEditRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Limits mirror the scene service (MAX_IMAGE_BYTES 10 MB, MAX_PROMPT_CHARS
     * 1000, JPEG/PNG/WebP). Files above PHP's upload_max_filesize fail the
     * "uploaded" check and also come back as 422.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'image' => ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:'.AiPhoto::MAX_KILOBYTES],
            'prompt' => ['required', 'string', 'max:1000'],
            'source_type' => ['required', 'string', 'in:upload,catalog'],
            'source_product_id' => ['nullable', 'required_if:source_type,catalog', 'integer', $this->visibleProduct()],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'image.required' => 'يرجى اختيار صورة.',
            'image.file' => 'تعذّر رفع الصورة. تأكد أن حجمها لا يتجاوز الحدّ المسموح.',
            'image.uploaded' => 'تعذّر رفع الصورة. تأكد أن حجمها لا يتجاوز الحدّ المسموح.',
            'image.mimes' => 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.',
            'image.mimetypes' => 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.',
            'image.max' => 'حجم الصورة يتجاوز 10 ميغابايت.',
            'prompt.required' => 'يرجى كتابة وصف التعديل المطلوب.',
            'prompt.string' => 'يرجى كتابة وصف التعديل المطلوب.',
            'prompt.max' => 'الوصف أطول من 1000 حرف.',
            'source_type.required' => 'مصدر الصورة غير صالح.',
            'source_type.string' => 'مصدر الصورة غير صالح.',
            'source_type.in' => 'مصدر الصورة غير صالح.',
            'source_product_id.required_if' => 'يرجى اختيار منتج من المتجر.',
            'source_product_id.integer' => 'المنتج المختار غير موجود.',
        ];
    }

    /** Only a product the catalog picker can show: the same rule as every customer surface. */
    private function visibleProduct(): Closure
    {
        return /** A product that customers can see. */ function (string $attribute, mixed $value, Closure $fail): void {
            if (! Product::query()->customerVisible()->whereKey($value)->exists()) {
                $fail('المنتج المختار غير موجود.');
            }
        };
    }

    /**
     * The scene editor reads error_code, message and errors
     * (SceneEditorPage.jsx, describeError).
     */
    protected function failedValidation(Validator $validator): void
    {
        throw new HttpResponseException(response()->json([
            'error_code' => 'validation',
            'message' => $validator->errors()->first(),
            'errors' => $validator->errors(),
        ], 422));
    }
}
