<?php

namespace App\Services\backoffice;

use App\Models\Cart;
use App\Models\InStoreSale;
use Illuminate\Support\Collection;

/** What each coupon did: how many sales it was used in, and what it took off them. */
class CouponUse
{
    /**
     * An order keeps the code only, so it counts for the coupon that has this code and was there when the order was
     * placed. A sale in a branch keeps the coupon itself.
     *
     * @param  'public'|'vip'  $audience
     * @return Collection<int, array{uses: int, discount: float}> by the coupon's id
     */
    public function of(string $audience): Collection
    {
        $coupons = $audience === 'vip' ? 'special_coupons' : 'coupons';
        $orders = Cart::query()->onlineSales()
            ->join($coupons, fn ($join) => $join
                // Codes are stored in capitals, so the comparison leaves their index usable.
                ->whereRaw("{$coupons}.code = UPPER(carts.coupon_name)")
                ->whereRaw("COALESCE(carts.placed_at, carts.created_at) >= {$coupons}.created_at"))
            ->groupBy("{$coupons}.id")
            ->selectRaw("{$coupons}.id as id, COUNT(*) as uses, SUM(carts.total_price_before_coupon - carts.total_price_after_coupon) as discount")
            ->toBase()->get();
        // A customer's own coupon is for the website only.
        $sales = $audience === 'vip' ? collect() : InStoreSale::query()->whereNotNull('coupon_id')
            ->groupBy('coupon_id')
            ->selectRaw('coupon_id as id, COUNT(*) as uses, SUM(coupon_discount) as discount')
            ->toBase()->get();

        return $orders->concat($sales)->groupBy('id')->map(fn (Collection $rows): array => [
            'uses' => (int) $rows->sum('uses'),
            'discount' => round((float) $rows->sum('discount'), 2),
        ]);
    }
}
