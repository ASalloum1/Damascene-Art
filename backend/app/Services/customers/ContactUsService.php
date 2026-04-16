<?php

namespace App\Services\customers;

use App\Models\ContactUs;
use App\Models\Customer;

class ContactUsService
{
    /**
     * @param  array{subject: string, message: string, description?: string|null}  $data
     */
    public function store(Customer $customer, array $data): ContactUs
    {
        return ContactUs::query()->create([
            'customer_id' => $customer->id,
            'subject' => $data['subject'],
            'message' => $data['message'],
            'description' => $data['description'] ?? null,
        ]);
    }
}
