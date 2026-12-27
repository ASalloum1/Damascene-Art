<?php

namespace App\Http\Resources\Accounts;

use App\Http\Resources\ApiResource;
use App\Models\User;
use App\Services\online\NoDefectRefusalCounts;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin User */
class UserResource extends ApiResource
{
    public function __construct(
        User $user,
        private readonly ?array $noDefectRefusals = null,
    ) {
        parent::__construct($user);
    }

    public function toArray(Request $request): array
    {
        $store = $this->storeManager?->store;

        return [
            'id' => $this->id,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'full_name' => ApiPresenter::fullName($this->first_name, $this->last_name),
            'email' => $this->email,
            'phone' => $this->phone,
            'address' => $this->address,
            'role' => $this->type,
            'role_label' => ApiPresenter::roleLabel($this->type),
            // stores.manager_id expects this id, not users.id.
            'store_manager_id' => $this->storeManager?->id,
            'status' => ApiPresenter::normalizeUserStatus($this->status ?: $this->storeManager?->status),
            'status_label' => ApiPresenter::userStatusLabel($this->status ?: $this->storeManager?->status),
            'store' => $store ? [
                'id' => $store->id,
                'name' => $store->name,
            ] : null,
            'registered_at' => $this->created_at,
            'last_active_at' => $this->last_active_at,
            // Customers only (#303): staff have no refusals to count.
            'no_defect_refusals' => $this->type === 'customers' ? NoDefectRefusalCounts::of($this->customer?->id, $this->noDefectRefusals) : null,
        ];
    }
}
