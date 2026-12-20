<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\Store;
use App\Support\BusinessDay;
use Illuminate\Database\Eloquent\Builder;

final readonly class DailyLogScope
{
    /** Only the combined admin view has no store. */
    public function __construct(public BusinessDay $day, public ?Store $store) {}

    public function atStore(Builder $query, string $time): Builder
    {
        return $query->when($this->store, fn ($q) => $q->where('store_id', $this->store->id))
            ->where($time, '>=', $this->day->startUtc())->where($time, '<', $this->day->endUtc());
    }
}
