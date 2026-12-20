<?php

namespace App\Services\online;

use App\Models\OrderRefusal;

/**
 * «مرات الرفض بلا عيب» (#303, #194): how many of a customer's orders were refused at delivery
 * without a defect. A refusal with a defect does not count against the customer. Only the admin
 * and the online manager see it.
 */
final class NoDefectRefusalCounts
{
    /**
     * One grouped query for a whole list; a customer with no such refusal is absent from the map.
     *
     * @param  iterable<int|string|null>  $customerIds
     * @return array<int, int> keyed by customers.id
     */
    public static function forCustomers(iterable $customerIds): array
    {
        $ids = collect($customerIds)->filter()->map(fn (int|string $id): int => (int) $id)->unique()->values();
        if ($ids->isEmpty()) {
            return [];
        }

        return OrderRefusal::query()
            ->join('carts', 'carts.id', '=', 'order_refusals.cart_id')
            ->where('order_refusals.reason', 'no_defect')
            ->whereIn('carts.customer_id', $ids->all())
            ->groupBy('carts.customer_id')
            ->selectRaw('carts.customer_id as customer_id, COUNT(*) as refusals')
            ->pluck('refusals', 'customer_id')
            ->mapWithKeys(fn (int|string $count, int|string $customerId): array => [(int) $customerId => (int) $count])
            ->all();
    }

    /**
     * The count for one customer, read from a preloaded map when a list has one.
     *
     * @param  array<int, int>|null  $preloaded  from forCustomers(), or null to query this customer alone
     */
    public static function of(int|string|null $customerId, ?array $preloaded = null): ?int
    {
        if (! $customerId) {
            return null;
        }
        $counts = $preloaded ?? self::forCustomers([$customerId]);

        return $counts[(int) $customerId] ?? 0;
    }
}
