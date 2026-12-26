<?php

namespace App\Http\Requests\StoreManagers;

/** What a new return draft and an edited one share: the returned items. */
abstract class ReturnDraftRequest extends BranchRequest
{
    public const REFUND_AMOUNT = ['nullable', 'regex:/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/D'];

    protected function itemRules(): array
    {
        return [
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.product_cart_id' => ['required', 'integer', 'min:1'],
            'items.*.unit_ordinal' => ['required', 'integer', 'min:1'],
            'items.*.decision' => ['required', 'in:accepted_sellable,accepted_damaged,rejected,promised'],
            'items.*.refund_amount' => self::REFUND_AMOUNT,
            'items.*.reason' => ['required', 'in:customer_preference,store_error,arrival_damage,customer_damage,other'],
            'items.*.note' => ['nullable', 'string', 'max:1000'],
            'items.*.fulfills_visit_item_id' => ['nullable', 'integer', 'min:1'],
            'items.*.return_request_item_id' => ['nullable', 'integer', 'min:1'],
        ];
    }
}
