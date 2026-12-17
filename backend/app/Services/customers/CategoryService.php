<?php

namespace App\Services\customers;

use App\Models\Category;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

class CategoryService
{
    /**
     * The active categories that hold a product the customer can see, in the saved order,
     * each with its count of visible products. «غير مصنف» is not a stored category, so it is
     * never listed. Customers never see the supplying branch (ADR 0041).
     *
     * @return Collection<int, Category>
     */
    public function all()
    {
        $visible = fn (Builder $products) => $products->customerVisible();

        return Category::query()
            ->where('is_active', true)
            ->whereHas('products', $visible)
            ->withCount(['products' => $visible])
            ->orderBy('position')
            ->orderBy('id')
            ->get()
            ->makeHidden('store_id');
    }
}
