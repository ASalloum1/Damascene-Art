<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\RateFeedbackProduct;
use App\Models\Store;
use App\Models\StoreManager;
use App\Support\ProductImagePath;
use Database\Seeders\Concerns\PlacesBranchStock;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

class CatalogSeeder extends Seeder
{
    use PlacesBranchStock;

    /**
     * Synthetic placeholder JPEGs, one per catalogue image name. Never put
     * real product or owner photos here.
     */
    private const PLACEHOLDER_DIRECTORY = __DIR__.'/catalog-images';

    public function run(): void
    {
        $stores = [
            [
                'manager_email' => 'manager1@example.com',
                'name' => 'Damascene Art Downtown',
                'address' => 'Downtown Damascus',
                'lat' => 33.5128,
                'lng' => 36.298,
                'status' => 'open',
                'categories' => [
                    [
                        'name' => 'ديكور يدوي',
                        'name_en' => 'Handmade Decor',
                        'products' => [
                            ['name' => 'Mosaic Mirror', 'old_price' => 120, 'new_price' => 95, 'amount' => 10, 'image' => '/storage/mosaic-mirror.jpg', 'status' => 'available', 'average_rate' => 4.6, 'feedback' => 'Beautiful craftsmanship and premium finish.', 'rate' => 5],
                            ['name' => 'Wooden Box', 'old_price' => 55, 'new_price' => 42, 'amount' => 18, 'image' => '/storage/wooden-box.jpg', 'status' => 'available', 'average_rate' => 4.3, 'feedback' => 'Elegant design with practical storage.', 'rate' => 4],
                        ],
                    ],
                    [
                        'name' => 'هدايا تقليدية',
                        'name_en' => 'Traditional Gifts',
                        'products' => [
                            ['name' => 'Copper Tray', 'old_price' => 80, 'new_price' => 65, 'amount' => 12, 'image' => '/storage/copper-tray.jpg', 'status' => 'available', 'average_rate' => 4.7, 'feedback' => 'Customers love the engraved details.', 'rate' => 5],
                            ['name' => 'Damascus Lantern', 'old_price' => 95, 'new_price' => 79, 'amount' => 9, 'image' => '/storage/damascus-lantern.jpg', 'status' => 'available', 'average_rate' => 4.8, 'feedback' => 'Warm lighting and authentic style.', 'rate' => 5],
                        ],
                    ],
                ],
            ],
            [
                'manager_email' => 'manager2@example.com',
                'name' => 'Damascene Art Coast',
                'address' => 'Latakia Seaside Road',
                'lat' => 35.5001,
                'lng' => 35.778,
                'status' => 'open',
                'categories' => [
                    [
                        'name' => 'إكسسوارات منزلية',
                        'name_en' => 'Home Accessories',
                        'products' => [
                            ['name' => 'Ceramic Vase', 'old_price' => 48, 'new_price' => 39, 'amount' => 22, 'image' => '/storage/ceramic-vase.jpg', 'status' => 'available', 'average_rate' => 4.4, 'feedback' => 'Clean shapes and soft colors.', 'rate' => 4],
                            ['name' => 'Wall Hanging', 'old_price' => 70, 'new_price' => 58, 'amount' => 14, 'image' => '/storage/wall-hanging.jpg', 'status' => 'available', 'average_rate' => 4.5, 'feedback' => 'Adds a strong traditional touch to rooms.', 'rate' => 4],
                        ],
                    ],
                    [
                        'name' => 'مجموعة موسمية',
                        'name_en' => 'Seasonal Collection',
                        'products' => [
                            ['name' => 'Ramadan Candle Set', 'old_price' => 35, 'new_price' => 29, 'amount' => 30, 'image' => '/storage/ramadan-candle-set.jpg', 'status' => 'available', 'average_rate' => 4.2, 'feedback' => 'Popular seasonal bundle with solid demand.', 'rate' => 4],
                            ['name' => 'Gift Basket', 'old_price' => 110, 'new_price' => 92, 'amount' => 7, 'image' => '/storage/gift-basket.jpg', 'status' => 'available', 'average_rate' => 4.9, 'feedback' => 'High-value gift option for premium buyers.', 'rate' => 5],
                        ],
                    ],
                ],
            ],
        ];

        foreach ($stores as $storeData) {
            $manager = StoreManager::query()
                ->whereHas('user', fn ($query) => $query->where('email', $storeData['manager_email']))
                ->firstOrFail();

            $store = Store::firstOrNew(['name' => $storeData['name']]);
            if (! $store->exists) {
                $store->fill([
                    ...Store::DEFAULT_HOURS,
                    'lat' => $storeData['lat'],
                    'lng' => $storeData['lng'],
                ]);
            }
            $store->fill([
                'store_manager_id' => $manager->id,
                'address' => $storeData['address'],
                'status' => $storeData['status'],
            ])->save();

            foreach ($storeData['categories'] as $categoryData) {
                // Categories are catalog-wide; the branch holds the stock (ADR 0043).
                $category = Category::updateOrCreate(['name' => $categoryData['name']], ['name_en' => $categoryData['name_en']]);

                foreach ($categoryData['products'] as $productData) {
                    $feedback = $productData['feedback'];
                    $rate = $productData['rate'];
                    unset($productData['feedback']);
                    unset($productData['rate']);
                    $this->ensureImageFile($productData['image']);

                    $product = Product::updateOrCreate(
                        [
                            'category_id' => $category->id,
                            'name' => $productData['name'],
                        ],
                        $productData
                    );
                    $this->placeInBranch($product, $store, (int) $productData['amount']);

                    // Staff-queue samples: with no customer behind them they never show on the storefront (ADR 0031).
                    RateFeedbackProduct::updateOrCreate(
                        ['product_id' => $product->id, 'customer_id' => null],
                        ['feedback' => $feedback, 'rate' => $rate]
                    );
                }
            }
        }
    }

    /**
     * Gallery rows created from `products.image` and the visual-search sync
     * read this file, so it must exist. A file already on the disk is kept.
     */
    private function ensureImageFile(string $image): void
    {
        $path = ProductImagePath::resolveStoragePath($image);
        $disk = Storage::disk('public');
        if ($disk->exists($path)) {
            return;
        }

        $placeholder = self::PLACEHOLDER_DIRECTORY.'/'.basename($path);
        $bytes = is_file($placeholder) ? file_get_contents($placeholder) : false;
        if (! is_string($bytes) || $bytes === '') {
            throw new RuntimeException("CatalogSeeder has no placeholder for {$path}.");
        }

        if (! $disk->put($path, $bytes)) {
            throw new RuntimeException("CatalogSeeder could not write {$path} to public storage.");
        }
    }
}
