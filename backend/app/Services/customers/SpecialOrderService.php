<?php

namespace App\Services\customers;

use App\Models\Customer;
use App\Models\SpecialOrder;

class SpecialOrderService
{
    /**
     * @param  array{category: string, variants: string, pudget: int|float|string, description: string, photo?: string|null}  $data
     */
    public function store(Customer $customer, array $data): SpecialOrder
    {
        return SpecialOrder::query()->create([
            'customer_id' => $customer->id,
            'category' => $data['category'],
            'variants' => $data['variants'],
            'pudget' => $data['pudget'],
            'description' => $data['description'],
            'photo' => $data['photo'] ?? null,
        ]);
    }
}
