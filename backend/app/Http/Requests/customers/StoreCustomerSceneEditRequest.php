<?php

namespace App\Http\Requests\customers;

use App\Models\Product;
use App\Services\shared\SceneAllowance;
use App\Support\AiPhoto;
use App\Support\Lettering;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Str;

/**
 * POST /api/customers/scene/customer-edit (multipart/form-data), from frontend/customer-guest/src/room/scenes.ts and
 * src/picture/, in three ways:
 * - with `place`, a product of the shop in a photo of the customer's own place;
 * - with neither `place` nor `image`, a product of the shop as the customer wishes it, with words on it or not;
 * - with `image`, a photo and a text that says how to change it.
 */
class StoreCustomerSceneEditRequest extends FormRequest
{
    /** The scene service takes no longer one (its MAX_TEXT_CHARS). */
    public const LONGEST_TEXT = 60;

    /** The page has a sentence of its own for it, in the customer's language (src/picture/words.ts). */
    public const NO_WORDS_ON_TILE = 'scene.no_words_on_tile';

    private bool $asksForWordsOnTile = false;

    private ?string $lettering = null;

    public function authorize(): bool
    {
        return true;
    }

    /** One line, one space between the words: no letter is changed. */
    protected function prepareForValidation(): void
    {
        if (is_string($this->input('text'))) {
            $text = Str::squish($this->input('text'));
            $this->merge(['text' => $text === '' ? null : $text]);
        }

        if ($this->input('source_type') !== 'catalog' || $this->hasFile('place')) {
            return;
        }

        $product = Product::query()->customerVisible()->with('category')->find($this->integer('source_product_id'));
        $this->lettering = $product ? Lettering::on($product) : null;

        // The model defaults to shell. On metal the workshop can only engrave the letters.
        $prompt = $this->input('prompt');
        if ($this->lettering === Lettering::NO_SHELL && ! $this->hasFile('image') && $this->input('craft') === null
            && ($this->filled('text') || (is_string($prompt) && Lettering::isWishedIn($prompt)))) {
            $this->merge(['craft' => 'laser']);
        }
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
            /** For a product of the shop (`catalog`) the server takes the product's own photo. */
            'image' => ['required_unless:source_type,catalog', 'file', 'mimes:jpg,jpeg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:'.AiPhoto::MAX_KILOBYTES],
            /** With `place`, only where the product should stand. Without `image` too, what should be different on the product. */
            'prompt' => ['required_without_all:place,text', 'nullable', 'string', 'max:1000', $this->noWordsOnTile()],
            /** The words to read on the product, letter for letter: a name or a dedication. Painted tile takes none. */
            'text' => ['nullable', 'string', 'max:'.self::LONGEST_TEXT, 'missing_with:image,place', $this->noWordsOnTile()],
            /** Naskh, Ruqaa or Kufic. */
            'hand' => ['nullable', 'string', 'in:naskh,ruqaa,kufi'],
            /** Mother-of-pearl, or engraved by laser. Copper and brass take laser only. */
            'craft' => ['nullable', 'string', $this->lettering === Lettering::NO_SHELL ? 'in:laser' : 'in:shell,laser'],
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
            'image.required_unless' => 'يرجى اختيار صورة.',
            'image.file' => 'تعذّر رفع الصورة. تأكد أن حجمها لا يتجاوز الحدّ المسموح.',
            'image.uploaded' => 'تعذّر رفع الصورة. تأكد أن حجمها لا يتجاوز الحدّ المسموح.',
            'image.mimes' => 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.',
            'image.mimetypes' => 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.',
            'image.max' => 'حجم الصورة يتجاوز 10 ميغابايت.',
            'prompt.required_without_all' => 'يرجى كتابة وصف التعديل المطلوب.',
            'prompt.string' => 'يرجى كتابة وصف التعديل المطلوب.',
            'prompt.max' => 'الوصف أطول من 1000 حرف.',
            'text.string' => 'يرجى كتابة الاسم أو الكلمات التي تريدها على المنتج.',
            'text.max' => 'الاسم أو الكتابة أطول من 60 حرفاً.',
            'text.missing_with' => 'الكتابة على المنتج لا تُرسَل مع صورة منك.',
            'hand.*' => 'شكل الخط غير معروف.',
            'craft.*' => 'طريقة الكتابة غير معروفة.',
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

    /** Painted tile cannot be engraved, so no picture may show words on it: neither those of `text`, nor a name that the wish asks for. */
    private function noWordsOnTile(): Closure
    {
        return /** Not words for a product of painted tile. */ function (string $attribute, mixed $value, Closure $fail): void {
            if ($this->lettering === Lettering::NONE && is_string($value) && ($attribute === 'text' || Lettering::isWishedIn($value))) {
                $this->asksForWordsOnTile = true;
                $fail('القيشاني لا يُحفر، لذلك لا نضع عليه اسماً ولا كتابة. نضعهما على الخشب أو النحاس.');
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
            'error_code' => $this->asksForWordsOnTile ? self::NO_WORDS_ON_TILE : 'validation',
            'message' => $validator->errors()->first(),
            'errors' => $validator->errors(),
        ], 422));
    }
}
