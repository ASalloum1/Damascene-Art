<?php

namespace App\Http\Resources\Accounts;

use App\Models\User;
use App\Services\customers\ProfilePhotoService;
use Illuminate\Http\Request;

/**
 * A staff member's own account on «الملف الشخصي», with their photo and what the form may upload.
 *
 * @mixin User
 */
class StaffProfileResource extends UserResource
{
    public function toArray(Request $request): array
    {
        return [
            ...parent::toArray($request),
            'branch_disabled' => $this->type === 'store-manager' && $this->storeManager?->store?->isActive() === false,
            'profile_photo_url' => ProfilePhotoService::url($this->resource),
            'profile_photo_limits' => ProfilePhotoService::limits(),
        ];
    }
}
