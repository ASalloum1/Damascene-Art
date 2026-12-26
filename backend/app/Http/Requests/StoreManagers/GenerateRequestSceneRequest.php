<?php

namespace App\Http\Requests\StoreManagers;

class GenerateRequestSceneRequest extends BranchRequest
{
    public function rules(): array
    {
        return [
            'theme_id' => ['required', 'string', 'max:100'],
        ];
    }
}
