<?php

namespace App\Http\Resources\Accounts;

use App\Http\Resources\ApiResource;
use App\Models\User;
use App\Services\customers\ProfilePhotoService;
use Illuminate\Http\Request;

/**
 * Who is signed in here, with what the site or the staff panel (`$scope`) needs to know about the account.
 *
 * @mixin User
 */
class SignedInUserResource extends ApiResource
{
    public function __construct(
        User $user,
        private readonly string $scope,
        private readonly ?string $channelKey,
    ) {
        parent::__construct($user);
    }

    public function toArray(Request $request): array
    {
        $manager = $this->scope === 'staff' && in_array($this->type, ['store-manager', 'online-manager'], true)
            ? $this->storeManager()->with('store')->first()
            : null;

        return [
            'id' => $this->id,
            /** @var string */
            'type' => $this->type,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'email' => $this->email,
            'phone' => $this->phone,
            'address' => $this->address,
            'broadcast_channel_key' => $this->channelKey,
            ...($this->scope === 'customer' ? [
                'profile_photo_url' => ProfilePhotoService::url($this->resource),
                'google_picture_waiting' => $this->google_picture !== null,
                'has_password' => $this->password !== null,
            ] : []),
            ...($this->scope === 'staff' ? [
                /** @var int|null */
                'actor_profile_id' => $this->type === 'admin' ? $this->admin()->value('id') : $manager?->id,
                /** @var int|null */
                'store_id' => $manager?->store?->id,
            ] : []),
        ];
    }
}
