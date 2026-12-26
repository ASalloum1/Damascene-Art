<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Services\backoffice\CategoryCreator;
use Illuminate\Contracts\Validation\Validator;

/** A new category, or the edited one in the address. */
class CategoryRequest extends ApiFormRequest
{
    public function rules(): array
    {
        $category = $this->route('category');

        return [
            'name' => CategoryCreator::nameRules($category),
            'name_en' => CategoryCreator::englishNameRules($category),
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    protected function failedValidation(Validator $validator): void
    {
        throw CategoryCreator::refusal($validator);
    }
}
