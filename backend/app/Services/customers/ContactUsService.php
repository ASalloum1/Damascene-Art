<?php

namespace App\Services\customers;

use App\Models\ContactUs;
use App\Models\Customer;
use App\Services\shared\NotificationService;

class ContactUsService
{
    public function __construct(
        private readonly NotificationService $notificationService,
    ) {
    }

    /**
     * @param  array{subject: string, message: string, description?: string|null, type?: string|null, store_id?: int|null}  $data
     */
    public function store(Customer $customer, array $data): ContactUs
    {
        $contactUs = ContactUs::query()->create([
            'customer_id' => $customer->id,
            'store_id' => $data['store_id'] ?? null,
            'subject' => $data['subject'],
            'message' => $data['message'],
            'description' => $data['description'] ?? null,
            'type' => $data['type'] ?? 'inquiry',
            'status' => 'new',
            'is_read' => false,
        ]);

        $this->notificationService->notifyNewContact($contactUs);

        return $contactUs;
    }
}
