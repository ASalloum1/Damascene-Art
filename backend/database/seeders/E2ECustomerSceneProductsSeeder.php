<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Support\ProductImagePath;
use Database\Seeders\Concerns\PlacesBranchStock;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/**
 * The five products whose scenes stand on the home page (#402). The site knows them by name
 * (frontend/customer-guest/src/pieces/products.ts), so without them a test shop has a home page without its
 * scenes. In a category of their own and older than every other product, so the lists of the other tests keep
 * their first products. This seeder is invoked only by the customer E2E stack.
 */
class E2ECustomerSceneProductsSeeder extends Seeder
{
    use PlacesBranchStock;

    public const CATEGORY = 'منتجات الصفحة الرئيسية';

    private const IMAGE = 'product-images/e2e-home-scenes.png';

    /** Name => [English name, price]. */
    public const PRODUCTS = [
        'صندوق بأغصان الصدف الأبيض' => ['Box with white shell branches', 190],
        'صندوق موزاييك مثمّن' => ['Octagonal mosaic box', 210],
        'شنتة خشب بأربع نجوم من الصدف' => ['Wooden clutch with four shell stars', 140],
        'صينية مثمّنة محفورة ومطعّمة بالصدف' => ['Carved octagonal tray with shell inlay', 130],
        'صندوق طاولة زهر مطعّم بالصدف' => ['Backgammon box with shell inlay', 260],
    ];

    public function run(): void
    {
        $bytes = file_get_contents(dirname(base_path()).'/frontend/Admin-panel/tests/fixtures/product-request.png');
        if (! is_string($bytes) || $bytes === '') {
            throw new RuntimeException('The image fixture of the scene products is missing.');
        }
        Storage::disk('public')->put(self::IMAGE, $bytes);

        $category = Category::query()->updateOrCreate(['name' => self::CATEGORY], ['name_en' => 'Home page products', 'is_active' => true]);
        $branch = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        foreach (self::PRODUCTS as $name => [$englishName, $price]) {
            $product = Product::query()->updateOrCreate(['name' => $name], [
                'name_en' => $englishName,
                'category_id' => $category->id,
                'details' => 'منتج من الخشب والصدف، يُصنع باليد.',
                'old_price' => $price,
                'new_price' => $price,
                'amount' => 4,
                'image' => ProductImagePath::url(self::IMAGE),
                'status' => 'available',
            ]);
            $product->forceFill(['created_at' => now()->subYear()])->save();
            $this->placeInBranch($product, $branch, 4);
        }
    }
}
