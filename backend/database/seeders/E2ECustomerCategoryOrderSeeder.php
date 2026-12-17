<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Database\Seeder;

/**
 * Customer E2E stack (#323): a saved category order that differs from creation order, an
 * active category with no product, and one whose only product is hidden online. Neither of
 * those two may reach the storefront. Adds no product a customer can see.
 */
class E2ECustomerCategoryOrderSeeder extends Seeder
{
    /** The storefront order, by name; created earlier by CatalogSeeder and E2ECheckoutInventorySeeder. */
    public const SAVED_ORDER = [
        'Seasonal Collection',
        'Traditional Gifts',
        'Home Accessories',
        'Handmade Decor',
        'Checkout E2E Fixtures',
    ];

    public function run(): void
    {
        $empty = Category::query()->updateOrCreate(['name' => 'رف فارغ'], ['name_en' => 'Empty Shelf', 'is_active' => true]);
        $hidden = Category::query()->updateOrCreate(['name' => 'منتجات مخفية'], ['name_en' => 'Hidden Products', 'is_active' => true]);
        Product::query()->updateOrCreate(['name' => 'E2E Hidden Online Lamp'], [
            'category_id' => $hidden->id,
            'old_price' => 40,
            'new_price' => 35,
            'amount' => 5,
            'status' => 'active',
            'online_hidden' => true,
            'average_rate' => 0,
        ]);

        // The empty and hidden-only categories sit between visible ones, so leaving them out shows.
        $order = [...array_slice(self::SAVED_ORDER, 0, 1), $empty->name, $hidden->name, ...array_slice(self::SAVED_ORDER, 1)];
        foreach ($order as $index => $name) {
            Category::query()->where('name', $name)->firstOrFail()->update(['position' => $index + 1]);
        }
    }
}
