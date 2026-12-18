<?php

namespace App\Services\backoffice;

use App\Models\Category;
use App\Rules\NotUncategorizedName;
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
     * @throws ValidationException
     */
    public function findOrCreateByName(string $name, string $field = 'category_name'): Category
    {
        $existing = Category::query()->where('name', $name)->first();
        if ($existing) {
            return $existing;
        }

        $validator = Validator::make([$field => $name], [$field => self::nameRules()]);
        if ($validator->fails()) {
            throw new ValidationException($validator);
        }

        return $this->create(['name' => $name]);
    }
}
