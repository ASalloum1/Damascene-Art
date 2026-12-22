<?php

namespace Database\Seeders\Concerns;

use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;

/**
 * Puts a seeded product in a branch the way the #321 migration places a legacy
 * product (ADR 0043): the quantity is the branch's balance, and the branch is an
 * online source showing the product, so it still sells online.
 */
trait PlacesBranchStock
{
    protected function placeInBranch(Product $product, Store $branch, int $quantity): void
    {
        StoreStockBalance::query()->updateOrCreate(
            ['product_id' => $product->id, 'store_id' => $branch->id],
            ['quantity' => $quantity],
        );
        $product->forceFill(['amount' => 0])->save();
        OnlineSourcePreference::query()->updateOrCreate(['store_id' => $branch->id], ['enabled' => true]);
        OnlineProductSourcePreference::query()->updateOrCreate(
            ['product_id' => $product->id, 'store_id' => $branch->id],
            ['visible' => true],
        );
    }
}
