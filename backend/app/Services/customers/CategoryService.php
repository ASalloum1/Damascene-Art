<?php

namespace App\Services\customers;

use App\Models\Category;
use Illuminate\Database\Eloquent\Collection;

class CategoryService
{
    /**
     * @return Collection<int, Category>
     */
    public function all()
    {
        return Category::query()
            ->where('is_active', true)
            ->orderBy('position')
            ->orderBy('id')
            ->get();
    }
}
