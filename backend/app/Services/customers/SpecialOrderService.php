<?php

namespace App\Services\customers;

use App\Models\Customer;
use App\Models\SpecialOrder;
use App\Services\shared\NotificationService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

class SpecialOrderService
{
    public function __construct(
        private readonly NotificationService $notificationService,
    ) {
    }

    /**
     * @param  array{category: string, variants: string, pudget: int|float|string, description: string, photo?: UploadedFile|null, store_id?: int|null}  $data
     */
    public function store(Customer $customer, array $data): SpecialOrder
    {
        $photoPath = null;

        if (($data['photo'] ?? null) instanceof UploadedFile) {
            $photoPath = $data['photo']->store('special-orders', 'public');
        } elseif (is_string($data['photo'] ?? null)) {
            $photoPath = $data['photo'];
        }

        $specialOrder = SpecialOrder::query()->create([
            'customer_id' => $customer->id,
            'store_id' => $data['store_id'] ?? null,
            'category' => $data['category'],
            'variants' => $data['variants'],
            'pudget' => $data['pudget'],
            'description' => $data['description'],
            'photo' => $photoPath,
            'status' => 'new',
            'is_read' => false,
        ]);

        $this->notificationService->notifyNewSpecialOrder($specialOrder);

        return $specialOrder;
    }
}
