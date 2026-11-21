<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Models\Customer;
use Illuminate\Database\Eloquent\Builder;

class CartLifecycleService
{
    private const EXPIRY_DAYS = 7;

    /** @return Builder<Cart> */
    public function activeCartQuery(Customer $customer): Builder
    {
        $cutoff = now()->subDays(self::EXPIRY_DAYS);

        return Cart::query()
            ->where('customer_id', $customer->id)
            ->where('status', 'in-progres')
            ->where(function (Builder $query) use ($cutoff): void {
                $query
                    ->where('last_items_changed_at', '>', $cutoff)
                    ->orWhere(function (Builder $legacyQuery) use ($cutoff): void {
                        $legacyQuery
                            ->whereNull('last_items_changed_at')
                            ->where('created_at', '>', $cutoff);
                    });
            });
    }

    public function markItemsChanged(Cart $cart): Cart
    {
        return $this->advancePricingRevision($cart, [
            'last_items_changed_at' => now(),
        ]);
    }

    public function markPricingChanged(Cart $cart): Cart
    {
        return $this->advancePricingRevision($cart);
    }

    /** @param array<string, mixed> $attributes */
    private function advancePricingRevision(Cart $cart, array $attributes = []): Cart
    {
        $cart->forceFill($attributes + [
            'pricing_revision' => ((int) $cart->pricing_revision) + 1,
        ])->save();

        return $cart;
    }
}
