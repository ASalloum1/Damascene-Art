<?php

namespace App\Http\Resources\Accounts;

use App\Http\Resources\ApiResource;
use App\Models\Address;
use Illuminate\Http\Request;

/**
 * A delivery address of a customer.
 *
 * @mixin Address
 */
class AddressResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'customer_id' => $this->customer_id,
            'country' => $this->country,
            'street' => $this->street,
            'city' => $this->city,
            'zip_code' => $this->zip_code,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
            'is_domestic' => $this->is_domestic,
        ];
    }
}
