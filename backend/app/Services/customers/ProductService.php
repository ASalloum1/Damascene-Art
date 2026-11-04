<?php

namespace App\Services\customers;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Database\Eloquent\Collection;

class ProductService
{
    /**
     * @return Collection<int, Product>
     */
    public function allWithCategories()
    {
        return Product::query()
            ->with('category')
            ->orderBy('id')
            ->get();
    }

    public function findCategoryOrFail(int $categoryId): Category
    {
        return Category::query()->findOrFail($categoryId);
    }

    public function findProductOrFail(int $productId): Product
    {
        return Product::query()
            ->with('category')
            ->findOrFail($productId);
    }

    /**
     * @return Collection<int, Product>
     */
    public function byCategory(Category $category)
    {
        return Product::query()
            ->where('category_id', $category->id)
            ->with('category')
            ->orderBy('id')
            ->get();
    }
}
