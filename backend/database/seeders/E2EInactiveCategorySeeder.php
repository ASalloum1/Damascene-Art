<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use Database\Seeders\Concerns\PlacesBranchStock;
use Illuminate\Database\Seeder;

/**
 * Customer and store-manager E2E stacks (#320, #328): an inactive category whose
 * product has stock in Downtown that sells online, so only the category hides it
 * from customers while the branch still sells it. It adds no product a customer
 * can see, so the shop pages other journeys pin stay as they were; the product has
 * no image and a price far from the others, so visual search and «منتجات مشابهة»
 * stay as they were too. Never invoked by DatabaseSeeder.
 */
class E2EInactiveCategorySeeder extends Seeder
{
    use PlacesBranchStock;

    public const CATEGORY = 'فخار دمشقي';

    public const PRODUCT = 'جرة فخار مزججة';

    public function run(): void
    {
        $paused = Category::query()->updateOrCreate(['name' => self::CATEGORY], [
            'name_en' => 'Damascene Pottery',
            'is_active' => false,
            'position' => ((int) Category::query()->where('name', '!=', self::CATEGORY)->max('position')) + 1,
        ]);

        $product = Product::query()->updateOrCreate(['name' => self::PRODUCT], [
            'name_en' => 'Glazed Clay Jar',
            'category_id' => $paused->id,
            'old_price' => 640,
            'new_price' => 590,
            'amount' => 0,
            'status' => 'active',
            'average_rate' => 0,
        ]);
        $this->placeInBranch($product, Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail(), 12);
    }
}
