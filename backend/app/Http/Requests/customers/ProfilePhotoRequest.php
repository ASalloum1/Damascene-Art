<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use App\Services\customers\ProfilePhotoService;

class ProfilePhotoRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return ['photo' => ProfilePhotoService::rules()];
    }
}
