<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Database\Seeder;

/**
 * Customer E2E stack (#324): an inactive category whose only product would otherwise sell
 * online (active, in legacy stock, not hidden). Customers must not see either until an
 * admin reactivates the category; tests/inactive-category.e2e.ts reactivates it and puts
 * it back.
 */
class E2ECustomerInactiveCategorySeeder extends Seeder
{
    public const CATEGORY = 'أقمشة موقوفة';

    public const PRODUCT = 'E2E Paused Brocade Scarf';

    public function run(): void
    {
        $category = Category::query()->updateOrCreate(
            ['name' => self::CATEGORY],
            ['name_en' => 'Paused Textiles', 'is_active' => false, 'position' => 99],
        );
        Product::query()->updateOrCreate(['name' => self::PRODUCT], [
            'category_id' => $category->id,
            'old_price' => 60,
            'new_price' => 45,
            'amount' => 5,
            'status' => 'active',
            'online_hidden' => false,
            'average_rate' => 0,
        ]);
    }
}
