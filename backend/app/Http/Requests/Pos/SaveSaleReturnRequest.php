<?php

namespace App\Http\Requests\Pos;

use Illuminate\Foundation\Http\FormRequest;

class SaveSaleReturnRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'sale_id' => ['required', 'integer', 'min:1'],
            /** Required when a saved return is changed, and refused for a new one. */
            'revision' => [$this->route('id') ? 'required' : 'prohibited', 'integer', 'min:1'],
            'items' => ['required', 'array', 'min:1'],
            'items.*' => ['array:sale_item_id,unit_ordinal,outcome,amount,rejected_condition'],
            'items.*.sale_item_id' => ['required', 'integer', 'min:1'],
            'items.*.unit_ordinal' => ['required', 'integer', 'min:1'],
            'items.*.outcome' => ['required', 'in:sellable,damaged,rejected'],
            'items.*.rejected_condition' => ['sometimes', 'prohibited_unless:items.*.outcome,rejected', 'in:good,damaged'],
            'items.*.amount' => ['sometimes', 'required', 'regex:/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/D'],
            'actual_paid' => ['prohibited'],
        ];
    }
}
