<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use Database\Seeders\Concerns\PlacesBranchStock;
use Illuminate\Database\Seeder;

/**
 * Customer and store-manager E2E stacks (#320, #328): an inactive category and an
 * uncategorized product, each with stock in Downtown that sells online, so only the
 * category decides whether a customer sees the first. Neither product has an image,
 * and their prices sit far from the other seeded products, so visual search and
 * «منتجات مشابهة» stay as they were. Never invoked by DatabaseSeeder.
 */
class E2ECategoryStatesSeeder extends Seeder
{
    use PlacesBranchStock;

    public const INACTIVE_CATEGORY = 'فخار دمشقي';

    public const INACTIVE_CATEGORY_PRODUCT = 'جرة فخار مزججة';

    public const UNCATEGORIZED_PRODUCT = 'سلة قش مجدولة';

    public function run(): void
    {
        $downtown = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();

        $paused = Category::query()->updateOrCreate(['name' => self::INACTIVE_CATEGORY], [
            'name_en' => 'Damascene Pottery',
            'is_active' => false,
            'position' => ((int) Category::query()->where('name', '!=', self::INACTIVE_CATEGORY)->max('position')) + 1,
        ]);

        foreach ([
            [self::INACTIVE_CATEGORY_PRODUCT, 'Glazed Clay Jar', $paused->id, 640, 590],
            [self::UNCATEGORIZED_PRODUCT, 'Braided Straw Basket', null, 760, 720],
        ] as [$name, $nameEn, $categoryId, $oldPrice, $newPrice]) {
            $product = Product::query()->updateOrCreate(['name' => $name], [
                'name_en' => $nameEn,
                'category_id' => $categoryId,
                'old_price' => $oldPrice,
                'new_price' => $newPrice,
                'amount' => 0,
                'status' => 'active',
                'average_rate' => 0,
            ]);
            $this->placeInBranch($product, $downtown, 12);
        }
    }
}
