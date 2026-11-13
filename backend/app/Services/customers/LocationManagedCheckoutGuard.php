<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Models\StoreStockBalance;
use Symfony\Component\HttpKernel\Exception\HttpException;

class LocationManagedCheckoutGuard
{
    public function assertCartSupported(Cart $cart): void
    {
        $productIds = $cart->productCarts
            ->pluck('product_id')
            ->filter()
            ->unique()
            ->values();

        if ($productIds->isEmpty()) {
            return;
        }

        $hasLocationManagedStock = StoreStockBalance::query()
            ->whereIn('product_id', $productIds)
            ->exists();

        if ($hasLocationManagedStock) {
            throw new HttpException(409, 'Online checkout for location-managed stock is not available yet.');
        }
    }
}
