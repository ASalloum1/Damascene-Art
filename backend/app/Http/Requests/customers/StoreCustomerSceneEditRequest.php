<?php

namespace App\Http\Requests\customers;

use App\Models\Product;
use App\Services\shared\SceneAllowance;
use App\Support\AiPhoto;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

/**
 * POST /api/customers/scene/customer-edit (multipart/form-data), from frontend/customer-guest/src/room/scenes.ts, in two ways:
 * - a photo and a text that says how to change it;
 * - with `place`, a product of the shop in a photo of the customer's own place.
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
            /** With `place`, the server takes the product's own photo instead. */
            'image' => ['required_without:place', 'file', 'mimes:jpg,jpeg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:'.AiPhoto::MAX_KILOBYTES],
            /** With `place`, only where the product should stand. */
            'prompt' => ['required_without:place', 'nullable', 'string', 'max:1000'],
            /** A photo of the customer's own place, to see the product in. */
            'place' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:'.AiPhoto::MAX_KILOBYTES],
            'source_type' => ['required', 'string', 'in:upload,catalog', $this->catalogWithPlace()],
            'source_product_id' => ['nullable', 'required_if:source_type,catalog', 'integer', $this->visibleProduct()],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'image.required_without' => 'يرجى اختيار صورة.',
            'image.file' => 'تعذّر رفع الصورة. تأكد أن حجمها لا يتجاوز الحدّ المسموح.',
            'image.uploaded' => 'تعذّر رفع الصورة. تأكد أن حجمها لا يتجاوز الحدّ المسموح.',
            'image.mimes' => 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.',
            'image.mimetypes' => 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.',
            'image.max' => 'حجم الصورة يتجاوز 10 ميغابايت.',
            'prompt.required_without' => 'يرجى كتابة وصف التعديل المطلوب.',
            'prompt.string' => 'يرجى كتابة وصف التعديل المطلوب.',
            'prompt.max' => 'الوصف أطول من 1000 حرف.',
            'place.file' => 'تعذّر رفع صورة المكان. تأكد أن حجمها لا يتجاوز 10 ميغابايت.',
            'place.uploaded' => 'تعذّر رفع صورة المكان. تأكد أن حجمها لا يتجاوز 10 ميغابايت.',
            'place.mimes' => 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.',
            'place.mimetypes' => 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.',
            'place.max' => 'حجم الصورة يتجاوز 10 ميغابايت.',
            'source_type.required' => 'مصدر الصورة غير صالح.',
            'source_type.string' => 'مصدر الصورة غير صالح.',
            'source_type.in' => 'مصدر الصورة غير صالح.',
            'source_product_id.required_if' => 'يرجى اختيار منتج من المتجر.',
            'source_product_id.integer' => 'المنتج المختار غير موجود.',
        ];
    }

    private function catalogWithPlace(): Closure
    {
        return /** Always `catalog` with `place`. */ function (string $attribute, mixed $value, Closure $fail): void {
            if ($value === 'upload' && $this->input('place', $this->file('place')) !== null) {
                $fail('مع صورة المكان يكون المنتج من المتجر.');
            }
        };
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
     * (frontend/customer-guest/src/room/scenes.ts, sceneError and refusedAt). No picture was asked for, so it is
     * none of the day's.
     */
    protected function failedValidation(Validator $validator): void
    {
        app(SceneAllowance::class)->giveBack(SceneAllowance::CUSTOMER_LIMITER, $this);

        throw new HttpResponseException(response()->json([
            'error_code' => 'validation',
            'message' => $validator->errors()->first(),
            'errors' => $validator->errors(),
        ], 422));
    }
}
