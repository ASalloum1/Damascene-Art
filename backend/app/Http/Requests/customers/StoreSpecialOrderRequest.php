<?php

namespace App\Http\Requests\customers;

use App\Models\Product;
use App\Models\SpecialOrder;
use App\Support\BusinessDay;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Validation\Rule;

/**
 * A custom order («طلب مخصص», #258) or a wholesale request («طلب جملة», #259) from
 * the stepped form: product lines and an optional reference photo. A custom order adds
 * a budget. A wholesale request needs 2 of each product, the organization, a phone and
 * the delivery city; its budget (with its basis), delivery date and extras are optional,
 * and the extra «أخرى» needs its note.
 * The wholesale fields are dropped from a custom order.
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
            'type' => ['required', 'string', Rule::in([SpecialOrder::TYPE_CUSTOM, SpecialOrder::TYPE_WHOLESALE])],
            'lines' => ['required', 'array', 'min:1', 'max:'.self::MAX_LINES],
            // Null is «أخرى»; a product must be one customers can see.
            'lines.*.product_id' => ['nullable', 'integer', $this->visibleProduct()],
            'lines.*.quantity' => ['required', 'integer', 'min:'.$this->minPerProduct(), 'max:99999'],
            'lines.*.description' => ['nullable', 'string', 'max:2000', 'required_without:lines.*.product_id'],
            /** Required when `type` is `custom`. */
            'budget' => [$this->isWholesale() ? 'nullable' : 'required', 'numeric', 'gt:0', 'max:99999999'],
            'budget_basis' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'nullable', 'string', Rule::in(SpecialOrder::BUDGET_BASES)],
            'organization' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'required', 'array'],
            'organization.name' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'required', 'string', 'max:120'],
            'organization.type' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'required', 'string', Rule::in(SpecialOrder::ORGANIZATION_TYPES)],
            'contact' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'required', 'array'],
            'contact.phone' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'required', 'string', 'max:30', 'regex:/^\+?[\d\s()-]+$/', $this->enoughDigits()],
            'delivery' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'required', 'array'],
            'delivery.city' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'required', 'string', 'max:80'],
            /** After today, by the clock of the store. */
            'delivery.date' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'nullable', 'date_format:Y-m-d', 'after:'.$this->siteToday()],
            'customizations' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'nullable', 'array'],
            'customizations.*' => ['exclude_unless:type,'.SpecialOrder::TYPE_WHOLESALE, 'string', 'distinct', Rule::in(SpecialOrder::CUSTOMIZATIONS)],
            /** Only when `type` is `wholesale` and `customizations` holds `other`. Required then. */
            'notes' => $this->otherNoteRules(),
            // Reference image, sent as multipart/form-data. 10 MB like the other
            // customer photos; php/uploads.ini lets PHP accept it.
            'photo' => ['nullable', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:10240'],
        ];
    }

    /**
     * The note of «أخرى» under «ملاحظات على الطلب» (owner, 58): only on a wholesale request
     * with «أخرى» chosen, and required then, as in prototype round 3. Whether it stays
     * required is open question 6 on #244; change it here only.
     *
     * @return array<int, mixed>
     */
    private function otherNoteRules(): array
    {
        $choosesOther = $this->isWholesale() && in_array('other', (array) $this->input('customizations', []), true);

        return [Rule::excludeIf(! $choosesOther), 'required', 'string', 'max:2000'];
    }

    private function siteToday(): string
    {
        return BusinessDay::today()->date();
    }

    private function isWholesale(): bool
    {
        return $this->input('type') === SpecialOrder::TYPE_WHOLESALE;
    }

    private function minPerProduct(): int
    {
        return $this->isWholesale() ? SpecialOrder::WHOLESALE_MIN_PER_PRODUCT : 1;
    }

    /** The form's rule: at least 7 digits in the phone number. */
    private function enoughDigits(): Closure
    {
        return /** At least 7 digits. */ function (string $attribute, mixed $value, Closure $fail): void {
            if (strlen((string) preg_replace('/\D/', '', (string) $value)) < 7) {
                $fail('The phone number is too short.');
            }
        };
    }

    private function visibleProduct(): Closure
    {
        return /** A product that customers can see. */ function (string $attribute, mixed $value, Closure $fail): void {
            $visible = Product::query()
                ->customerVisible()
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
