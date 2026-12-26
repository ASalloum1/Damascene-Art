<?php

namespace App\Support;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Models\Store;
use Illuminate\Support\Collection;

/**
 * What of an order belongs to one store, by the store saved with each line: a category never places a
 * product (ADR 0043). Without a store it is the whole order.
 */
final class OrderShare
{
    /** Where a line's saved copy keeps its store id: store_id, or store.id on older lines. */
    public const SNAPSHOT_STORE_ID_PATHS = ['store_id', 'store.id'];

    private function __construct() {}

    /** @return Collection<int, ProductCart> */
    public static function lines(Cart $order, ?Store $store): Collection
    {
        return $order->productCarts
            ->filter(fn (ProductCart $line): bool => ! $store || self::storeId($line) === $store->id)
            ->values();
    }

    /**
     * The merchandise before the coupon, after it, and the discount. A store carries the discount in
     * proportion to its lines.
     *
     * @return array{0: float, 1: float, 2: float}
     */
    public static function merchandise(Cart $order, ?Store $store = null): array
    {
        $subtotal = (float) ($order->total_price_before_coupon ?: $order->productCarts->sum('sum_price'));
        $afterDiscount = (float) ($order->total_price_after_coupon ?? $subtotal);
        $discount = max(0, $subtotal - $afterDiscount);

        if (! $store) {
            return [$subtotal, $afterDiscount, $discount];
        }

        $storeSubtotal = (float) self::lines($order, $store)->sum('sum_price');
        $storeDiscount = $subtotal > 0 ? round($discount * ($storeSubtotal / $subtotal), 2) : 0.0;

        return [$storeSubtotal, max(0, $storeSubtotal - $storeDiscount), $storeDiscount];
    }

    private static function storeId(ProductCart $line): ?int
    {
        $id = collect(self::SNAPSHOT_STORE_ID_PATHS)
            ->map(fn (string $path) => data_get($line->product_snapshot, $path))
            ->first(fn ($id): bool => $id !== null);

        return $id !== null ? (int) $id : null;
    }
}
