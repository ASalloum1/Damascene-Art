<?php

namespace App\Http\Requests\customers;

use App\Http\Requests\ApiFormRequest;
use App\Models\CustomerSceneEdit;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

/** GET /api/customers/scene/customer-edits, from frontend/customer-guest/src/room/scenes.ts and src/picture/. */
class ListCustomerSceneEditsRequest extends ApiFormRequest
{
    /** @return array<string, ValidationRule|array<mixed>|string> */
    public function rules(): array
    {
        return [
            /** Pictures of a room, or of a product as the customer wishes it. Without a word: of a room. */
            'purpose' => ['nullable', 'string', Rule::in(CustomerSceneEdit::PURPOSES)],
            /** Only the pictures of this product. */
            'product' => ['nullable', 'integer'],
        ];
    }
}
