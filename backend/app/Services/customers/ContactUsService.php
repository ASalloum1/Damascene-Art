<?php

namespace App\Services\customers;

use App\Models\ContactUs;
use App\Models\Customer;
use App\Services\messaging\SupportConversationService;
use App\Services\shared\NotificationService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

class ContactUsService
{
    public function __construct(
        private readonly NotificationService $notificationService,
        private readonly SupportConversationService $supportConversationService,
    ) {}

    /**
     * @param  array{subject: string, message: string, description?: string|null, type?: string|null, store_id?: int|null, linked_type?: string|null, linked_id?: int|null}  $data
     * @return array{contact_us: ContactUs, conversation: array<string, mixed>, message: array<string, mixed>}
     */
    public function storeWithConversation(Customer $customer, array $data, ?UploadedFile $image = null): array
    {
        $customer->loadMissing('user');

        return DB::transaction(function () use ($customer, $data, $image): array {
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

            $support = $this->supportConversationService->createFromCustomer(
                $customer->user,
                [
                    'subject' => $data['subject'],
                    'body' => $data['message'],
                    'linked_type' => $data['linked_type'] ?? null,
                    'linked_id' => isset($data['linked_id']) ? (int) $data['linked_id'] : null,
                ],
                $image,
                $contactUs,
            );

            $this->notificationService->notifyNewContact($contactUs);

            return [
                'contact_us' => $contactUs,
                'conversation' => $support['conversation'],
                'message' => $support['message'],
            ];
        });
    }

    /**
     * @param  array{subject: string, message: string, description?: string|null, type?: string|null, store_id?: int|null}  $data
     */
    public function store(Customer $customer, array $data): ContactUs
    {
        return $this->storeWithConversation($customer, $data)['contact_us'];
    }
}
