<?php

namespace App\Services\customers;

use App\Models\Category;
use Illuminate\Database\Eloquent\Collection;

class CategoryService
{
    /**
     * The active categories, without the branch a category belonged to: customers
     * never see the supplying branch (ADR 0041).
     *
     * @return Collection<int, Category>
     */
    public function all()
    {
        return Category::query()
            ->where('is_active', true)
            ->orderBy('position')
            ->orderBy('id')
            ->get()
            ->makeHidden('store_id');
    }
}
