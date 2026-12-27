<?php

namespace App\Http\Resources\Stores;

use App\Http\Resources\ApiResource;
use App\Models\Store;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin Store */
class StoreResource extends ApiResource
{
    /** @param  int  $toPrepareCount  online orders whose pieces this branch has not handed over yet (#404) */
    public function __construct(Store $store, private readonly int $ordersCount, private readonly int $toPrepareCount, private readonly float $monthlyRevenue)
    {
        parent::__construct($store);
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'description' => $this->description,
            'email' => $this->email,
            'phone' => $this->phone,
            'landline' => $this->landline,
            'address' => $this->address,
            'has_location' => $this->lat !== null && $this->lng !== null,
            'visit' => [
                'lat' => $this->lat,
                'lng' => $this->lng,
                ...$this->openingHours(),
                'name_en' => $this->name_en,
                'address_en' => $this->address_en,
                'description_en' => $this->description_en,
            ],
            'status' => ApiPresenter::normalizeStoreStatus($this->status),
            'status_label' => ApiPresenter::storeStatusLabel($this->status),
            'manager' => $this->manager?->user ? [
                'id' => $this->manager->user->id,
                'store_manager_id' => $this->manager->id,
                'name' => ApiPresenter::fullName($this->manager->user->first_name, $this->manager->user->last_name),
                'email' => $this->manager->user->email,
            ] : null,
            'products_count' => $this->products->count(),
            'orders_count' => $this->ordersCount,
            'orders_to_prepare_count' => $this->toPrepareCount,
            'monthly_revenue' => round($this->monthlyRevenue, 2),
            'employees_count' => $this->manager ? 1 : 0,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
