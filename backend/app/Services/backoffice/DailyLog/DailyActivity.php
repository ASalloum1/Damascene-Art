<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\Store;
use App\Support\BusinessDay;

final readonly class DailyActivity
{
    public function __construct(
        private Sales $sales,
        private Returns $returns,
        private Expenses $expenses,
        private Requests $requests,
    ) {}

    public function entries(BusinessDay $day, ?Store $store): array
    {
        if ($store?->system_key === 'central-warehouse') {
            return [];
        }

        $scope = new DailyLogScope($day, $store);
        $entries = [
            ...$this->sales->entries($scope),
            ...$this->returns->entries($scope),
            ...$this->expenses->entries($scope),
            ...($store === null ? $this->requests->entries($day) : []),
        ];

        return collect($entries)->sortBy([['occurred_at', 'desc'], ['id', 'asc']], SORT_NATURAL)->values()->all();
    }
}
