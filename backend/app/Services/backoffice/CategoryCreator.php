<?php

namespace App\Services\backoffice;

use App\Models\Category;
use App\Rules\NotUncategorizedName;
use Illuminate\Contracts\Validation\Validator as ValidatorContract;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The one place a category is created, from the category page or by name from a product
 * form or the owner-photo import: the same name rules, and a new category goes last.
 */
class CategoryCreator
{
    /** The stable codes a 422 carries under `codes.<field>`, so the page never matches English text. */
    public const NAME_RESERVED = 'category_name_reserved';

    public const NAME_TAKEN = 'category_name_taken';

    public const ORDER_STALE = 'category_order_stale';

    /**
     * The validated input, or a 422 with `errors` and, for a reserved or taken name, `codes`.
     *
     * @param  array<string, mixed>  $input
     * @param  array<string, mixed>  $rules
     * @return array<string, mixed>
     */
    public static function validate(array $input, array $rules): array
    {
        $validator = Validator::make($input, $rules);
        if ($validator->fails()) {
            throw self::refusal($validator);
        }

        return $validator->validated();
    }

    /** The 422 for fields that broke the rules below. */
    public static function refusal(ValidatorContract $validator): HttpResponseException
    {
        return self::invalid($validator, self::nameCodes($validator));
    }

    /**
     * The 422 the page reads; its message, for the owner-photo import, is the first error.
     *
     * @param  array<string, string>  $codes
     */
    public static function invalid(ValidatorContract $validator, array $codes): HttpResponseException
    {
        return new HttpResponseException(response()->json([
            'message' => 'Validation failed.',
            'errors' => $validator->errors(),
            ...($codes === [] ? [] : ['codes' => $codes]),
        ], 422), new ValidationException($validator));
    }

    /**
     * The Arabic name: 2 to 100 characters, not «غير مصنف», unique.
     *
     * @return array<int, mixed>
     */
    public static function nameRules(?Category $ignore = null): array
    {
        return ['required', 'string', 'min:2', 'max:100', new NotUncategorizedName, Rule::unique('categories', 'name')->ignore($ignore?->id)];
    }

    /**
     * @return array<int, mixed>
     */
    public static function englishNameRules(?Category $ignore = null): array
    {
        return ['nullable', 'string', 'max:100', new NotUncategorizedName, Rule::unique('categories', 'name_en')->ignore($ignore?->id)];
    }

    /**
     * @param  array{name: string, name_en?: string|null, is_active?: bool}  $data  validated by the rules above
     */
    public function create(array $data): Category
    {
        return DB::transaction(fn (): Category => Category::query()->create([
            'name' => $data['name'],
            'name_en' => $data['name_en'] ?? null,
            'is_active' => $data['is_active'] ?? true,
            'position' => ((int) Category::query()->max('position')) + 1,
        ]));
    }

    /**
     * The category with this Arabic name, created when there is none. A name the category
     * page would refuse fails under $field.
     *
     * @throws HttpResponseException
     */
    public function findOrCreateByName(string $name, string $field = 'category_name'): Category
    {
        $existing = Category::query()->where('name', $name)->first();
        if ($existing) {
            return $existing;
        }

        self::validate([$field => $name], [$field => self::nameRules()]);

        return $this->create(['name' => $name]);
    }

    /**
     * @return array<string, string>
     */
    private static function nameCodes(ValidatorContract $validator): array
    {
        $codes = [];
        foreach ($validator->failed() as $field => $failedRules) {
            if (isset($failedRules[NotUncategorizedName::class])) {
                $codes[$field] = self::NAME_RESERVED;
            } elseif (isset($failedRules['Unique'])) {
                $codes[$field] = self::NAME_TAKEN;
            }
        }

        return $codes;
    }
}
