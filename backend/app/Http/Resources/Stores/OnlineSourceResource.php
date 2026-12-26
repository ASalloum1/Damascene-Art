<?php

namespace App\Http\Resources\Stores;

use App\Http\Resources\ApiResource;
use App\Models\OnlineSourcePreference;
use App\Models\Store;
use Illuminate\Http\Request;

/**
 * A store whose stock the online store can sell.
 *
 * @mixin Store
 */
class OnlineSourceResource extends ApiResource
{
    public function __construct(
        Store $store,
        private readonly ?OnlineSourcePreference $preference,
    ) {
        parent::__construct($store);
    }

    public function toArray(Request $request): array
    {
        return [
            'store_id' => $this->id,
            'name' => $this->name,
            'kind' => $this->kind,
            'enabled' => (bool) ($this->preference?->enabled ?? false),
            /** @var int|null */
            'sort_order' => $this->preference?->sort_order,
        ];
    }
}
