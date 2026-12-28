<?php

namespace App\Http\Resources\Stores;

use App\Http\Resources\ApiResource;
use App\Models\Store;
use Illuminate\Http\Request;

/**
 * The branch at the head of a sale's receipt, as it is today.
 *
 * @mixin Store
 */
class ReceiptStoreResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'address' => $this->address,
            'english_address' => $this->englishDisplay('address'),
            'phone' => $this->phone,
        ];
    }
}
