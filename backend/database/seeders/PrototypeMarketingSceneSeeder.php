<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use App\Support\ProductImagePath;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/**
 * Preview-only seeder for issue #280 marketing scene prototype.
 * Populates realistic bilingual products with multi-photo galleries so the
 * catalog popup (search + all photos) can be evaluated against real backend data.
 * Uses only the repository's synthetic catalog placeholder images.
 */
class PrototypeMarketingSceneSeeder extends Seeder
{
    private const PLACEHOLDER_DIR = __DIR__.'/catalog-images';

    public function run(): void
    {
        $admin = User::query()->where('email', 'admin@example.com')->firstOrFail();
        $firstCategory = Category::query()->orderBy('id')->firstOrFail();
        $secondCategory = Category::query()->orderBy('id')->skip(1)->first() ?? $firstCategory;

        $gallerySpecs = [
            [
                'name' => 'صندوق خشبي مطعّم بالصدف الدمشقي',
                'name_en' => 'Mother-of-Pearl Inlaid Wooden Box',
                'category_id' => $firstCategory->id,
                'price' => 145,
                'files' => ['wooden-box.jpg', 'mosaic-mirror.jpg', 'gift-basket.jpg'],
            ],
            [
                'name' => 'صينية نحاس محفورة، دائرية 40 سم',
                'name_en' => 'Engraved Copper Tray, Round, 40 cm',
                'category_id' => $secondCategory->id,
                'price' => 92,
                'files' => ['copper-tray.jpg', 'damascus-lantern.jpg'],
            ],
            [
                'name' => 'مرآة موزاييك دمشقية، إطار جوزي',
                'name_en' => 'Damascus Mosaic Mirror, Walnut Frame',
                'category_id' => $firstCategory->id,
                'price' => 180,
                'files' => ['mosaic-mirror.jpg', 'wall-hanging.jpg'],
            ],
            [
                'name' => 'فانوس دمشقي مخرّم من النحاس',
                'name_en' => 'Pierced Brass Damascus Lantern',
                'category_id' => $secondCategory->id,
                'price' => 110,
                'files' => ['damascus-lantern.jpg', 'ramadan-candle-set.jpg', 'ceramic-vase.jpg'],
            ],
        ];

        foreach ($gallerySpecs as $spec) {
            $primaryPublicPath = $this->copyPlaceholderToPublic($spec['files'][0]);
            $product = Product::query()->updateOrCreate(
                ['name' => $spec['name']],
                [
                    'name_en' => $spec['name_en'],
                    'category_id' => $spec['category_id'],
                    'details' => 'قطعة حرفية دمشقية مصنّعة يدوياً لمعاينة توليد المشاهد التسويقية.',
                    'old_price' => $spec['price'] + 25,
                    'new_price' => $spec['price'],
                    'amount' => 8,
                    'image' => ProductImagePath::url($primaryPublicPath),
                    'status' => 'available',
                    'average_rate' => 4.8,
                ],
            );

            foreach ($spec['files'] as $idx => $fileName) {
                $path = $this->copyPlaceholderToPublic($fileName);
                ProductImage::query()->updateOrCreate(
                    ['product_id' => $product->id, 'image_path' => $path],
                    [
                        'source' => 'uploaded',
                        'is_primary' => $idx === 0,
                        'sort_order' => $idx,
                        'created_by_user_id' => $admin->id,
                    ],
                );
            }
        }

        // Ensure existing seeded products also have a gallery image row matching their image.
        foreach (Product::query()->with('productImages')->get() as $existing) {
            if ($existing->productImages->isNotEmpty() || ! $existing->image) {
                continue;
            }
            $storagePath = ProductImagePath::resolveStoragePath($existing->image);
            if ($storagePath && Storage::disk('public')->exists($storagePath)) {
                ProductImage::query()->firstOrCreate(
                    ['product_id' => $existing->id, 'image_path' => $storagePath],
                    [
                        'source' => 'uploaded',
                        'is_primary' => true,
                        'sort_order' => 0,
                        'created_by_user_id' => $admin->id,
                    ],
                );
            }
        }
    }

    private function copyPlaceholderToPublic(string $fileName): string
    {
        $publicPath = "product-images/proto-280/{$fileName}";
        if (! Storage::disk('public')->exists($publicPath)) {
            Storage::disk('public')->put($publicPath, $this->readPlaceholder($fileName));
        }

        return $publicPath;
    }

    private function readPlaceholder(string $fileName): string
    {
        $fullPath = self::PLACEHOLDER_DIR.'/'.$fileName;
        $bytes = is_file($fullPath) ? file_get_contents($fullPath) : false;
        if (! is_string($bytes) || $bytes === '') {
            throw new RuntimeException("Missing catalog placeholder image: {$fullPath}");
        }

        return $bytes;
    }
}
