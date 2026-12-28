<?php

namespace App\Http\Resources\Products;

use App\Models\Product;
use Illuminate\Http\Request;

/**
 * A product under an answer of the assistant, with the few words why it was chosen (#199).
 *
 * @mixin Product
 */
class AssistantProductResource extends ShopProductResource
{
    public function toArray(Request $request): array
    {
        return [
            ...parent::toArray($request),
            /** @var string Empty when the assistant gave no reason. */
            'reason' => $this->reason,
        ];
    }
}
