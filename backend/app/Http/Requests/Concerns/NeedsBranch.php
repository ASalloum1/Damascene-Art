<?php

namespace App\Http\Requests\Concerns;

use App\Models\Store;
use Illuminate\Http\Exceptions\HttpResponseException;

/** A manager's request about their own store. Without a store they hear that first, whatever they sent. */
trait NeedsBranch
{
    public const NO_STORE = 'This store manager is not assigned to a store.';

    public function authorize(): bool
    {
        return $this->user()->storeManager?->store instanceof Store;
    }

    protected function failedAuthorization(): void
    {
        throw new HttpResponseException(response()->json(['message' => self::NO_STORE], 403));
    }
}
