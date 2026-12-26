<?php

namespace App\Http\Requests\customers;

use Illuminate\Foundation\Http\FormRequest;

class LogVisualSearchClickRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'query_id' => ['required', 'integer', 'min:1'],
            'product_id' => ['required', 'integer', 'exists:products,id'],
            'result_position' => ['required', 'integer', 'min:1'],
            'similarity_score' => ['required', 'numeric', 'between:-1,1'],
        ];
    }
}
