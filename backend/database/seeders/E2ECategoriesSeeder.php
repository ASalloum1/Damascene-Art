<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use Database\Seeders\Concerns\PlacesBranchStock;
use Illuminate\Database\Seeder;

/**
 * Seeds realistic Arabic catalog-wide categories with products (plus one empty
 * category and uncategorized products) for the Admin category tests.
 * Leaves CatalogSeeder untouched.
 */
class E2ECategoriesSeeder extends Seeder
{
    use PlacesBranchStock;

    public function run(): void
    {
        $arabicCategories = [
            [
                'name' => 'شناتي جلد',
                'name_en' => 'Leather Bags',
                'position' => 1,
                'products' => [
                    [
                        'name' => 'حقيبة جلد طبيعي مطرزة دمشقية، بنية',
                        'name_en' => 'Embroidered Damascene Leather Bag, Brown',
                        'details' => 'جلد طبيعي مشغول يدوياً مع تطريز دمشقي تقليدي وبطانة قطنية.',
                        'old_price' => 140,
                        'new_price' => 115,
                        'amount' => 8,
                        'image' => '/storage/gift-basket.jpg',
                    ],
                    [
                        'name' => 'شنطة يد جلدية منقوشة، قياس متوسط',
                        'name_en' => 'Tooled Leather Handbag, Medium',
                        'details' => 'حقيبة يد جلدية منقوشة بنقوش هندسية دمشقية مع حزام قابل للتعديل.',
                        'old_price' => 98,
                        'new_price' => 85,
                        'amount' => 11,
                        'image' => '/storage/wooden-box.jpg',
                    ],
                ],
            ],
            [
                'name' => 'نحاسيات',
                'name_en' => 'Copperware',
                'position' => 2,
                'products' => [
                    [
                        'name' => 'صينية نحاس محفورة، دائرية 40 سم',
                        'name_en' => 'Engraved Copper Tray, Round, 40 cm',
                        'details' => 'صينية نحاس أصفر محفورة يدوياً بقطر 40 سم مناسبة للضيافة والديكور.',
                        'old_price' => 110,
                        'new_price' => 92,
                        'amount' => 14,
                        'image' => '/storage/copper-tray.jpg',
                    ],
                    [
                        'name' => 'إبريق قهوة نحاسي مطرق، سعة 600 مل',
                        'name_en' => 'Hammered Copper Coffee Pot, 600 ml',
                        'details' => 'دلة قهوة نحاسية مطرقة يدوياً بمقبض خشبي مريح.',
                        'old_price' => 75,
                        'new_price' => 64,
                        'amount' => 9,
                        'image' => '/storage/damascus-lantern.jpg',
                    ],
                    [
                        'name' => 'مبخرة نحاسية دمشقية مخرّمة',
                        'name_en' => 'Pierced Damascene Copper Incense Burner',
                        'details' => 'مبخرة نحاس مخرّمة بزخارف تقليدية مع غطاء محكم.',
                        'old_price' => 54,
                        'new_price' => 45,
                        'amount' => 16,
                        'image' => '/storage/ramadan-candle-set.jpg',
                    ],
                ],
            ],
            [
                'name' => 'صناديق موزاييك',
                'name_en' => 'Mosaic Boxes',
                'position' => 3,
                'products' => [
                    [
                        'name' => 'صندوق مجوهرات موزاييك مطعّم بالصدف، 24 سم',
                        'name_en' => 'Mother-of-Pearl Inlaid Mosaic Jewelry Box, 24 cm',
                        'details' => 'خشب جوز مطعّم بالصدف الطبيعي مع بطانة مخملية داخلية.',
                        'old_price' => 160,
                        'new_price' => 135,
                        'amount' => 6,
                        'image' => '/storage/wooden-box.jpg',
                    ],
                    [
                        'name' => 'علبة مناديل موزاييك خشبية دمشقية',
                        'name_en' => 'Damascene Mosaic Wooden Tissue Box',
                        'details' => 'علبة مناديل مزينة بالموزاييك الخشبي اليدوي.',
                        'old_price' => 62,
                        'new_price' => 52,
                        'amount' => 13,
                        'image' => '/storage/mosaic-mirror.jpg',
                    ],
                ],
            ],
            [
                'name' => 'أقمشة دامسكو',
                'name_en' => 'Damask Fabrics',
                'is_active' => false,
                'position' => 4,
                'products' => [
                    [
                        'name' => 'مفرش طاولة بروكار دمشقي ذهبي، 220 سم',
                        'name_en' => 'Gold Damascene Brocade Tablecloth, 220 cm',
                        'details' => 'قماش بروكار فاخر منسوج بخيوط ذهبية تقليدية.',
                        'old_price' => 185,
                        'new_price' => 155,
                        'amount' => 7,
                        'image' => '/storage/wall-hanging.jpg',
                    ],
                    [
                        'name' => 'شال حرير دامسكو مطرّز يدوياً',
                        'name_en' => 'Hand-Embroidered Damask Silk Shawl',
                        'details' => 'شال حرير طبيعي خفيف مع حواف مطرزة بعناية.',
                        'old_price' => 88,
                        'new_price' => 74,
                        'amount' => 15,
                        'image' => '/storage/ceramic-vase.jpg',
                    ],
                ],
            ],
            [
                'name' => 'تحف صدفية',
                'name_en' => null,
                'position' => 5,
                'products' => [
                    [
                        'name' => 'مرآة خشب مطعّمة بالصدف، 50 سم',
                        'name_en' => 'Mother-of-Pearl Inlaid Mirror, 50 cm',
                        'details' => 'إطار خشبي دمشقي مطعّم بالصدف الطبيعي بقطر 50 سم.',
                        'old_price' => 210,
                        'new_price' => 180,
                        'amount' => 4,
                        'image' => '/storage/mosaic-mirror.jpg',
                    ],
                ],
            ],
            [
                'name' => 'إكسسوارات تراثية',
                'name_en' => 'Heritage Accessories',
                'position' => 6,
                'products' => [],
            ],
        ];

        $seededIds = [];

        foreach ($arabicCategories as $categoryData) {
            $category = Category::query()->updateOrCreate(
                ['name' => $categoryData['name']],
                [
                    'name_en' => $categoryData['name_en'],
                    'is_active' => $categoryData['is_active'] ?? true,
                    'position' => $categoryData['position'],
                ]
            );
            $seededIds[] = $category->id;

            foreach ($categoryData['products'] as $productData) {
                Product::query()->updateOrCreate(
                    ['name' => $productData['name']],
                    [
                        'category_id' => $category->id,
                        'name_en' => $productData['name_en'],
                        'details' => $productData['details'],
                        'old_price' => $productData['old_price'],
                        'new_price' => $productData['new_price'],
                        'amount' => $productData['amount'],
                        'image' => $productData['image'],
                        'status' => 'active',
                        'average_rate' => 4.7,
                    ]
                );
            }
        }

        // Push legacy CatalogSeeder categories below the Arabic categories so Arabic names lead the list.
        $otherCategories = Category::query()
            ->whereNotIn('id', $seededIds)
            ->orderBy('id')
            ->get();

        $nextPosition = count($arabicCategories) + 1;
        foreach ($otherCategories as $other) {
            $other->forceFill(['position' => $nextPosition++])->save();
        }

        // Ensure at least two uncategorized products exist so «غير مصنف» shows a real count.
        $uncategorizedProducts = [
            [
                'name' => 'فانوس زجاجي ملوّن دمشقي، 30 سم',
                'name_en' => 'Damascene Stained Glass Lantern, 30 cm',
                'details' => 'فانوس يدوي بزجاج ملوّن مناسب للمداخل والحدائق.',
                'old_price' => 68,
                'new_price' => 56,
                'amount' => 10,
                'image' => '/storage/damascus-lantern.jpg',
            ],
            [
                'name' => 'شمعدان خشب جوز محفور يدوياً',
                'name_en' => 'Hand-Carved Walnut Wood Candle Holder',
                'details' => 'شمعدان خشب جوز طبيعي محفور بزخرفة نباتية دمشقية.',
                'old_price' => 42,
                'new_price' => 35,
                'amount' => 12,
                'image' => '/storage/ramadan-candle-set.jpg',
            ],
        ];

        foreach ($uncategorizedProducts as $index => $productData) {
            $product = Product::query()->updateOrCreate(
                ['name' => $productData['name']],
                [
                    'category_id' => null,
                    'name_en' => $productData['name_en'],
                    'details' => $productData['details'],
                    'old_price' => $productData['old_price'],
                    'new_price' => $productData['new_price'],
                    'amount' => $productData['amount'],
                    'image' => $productData['image'],
                    'status' => 'active',
                    'average_rate' => 4.5,
                ]
            );

            // The first one sits in Downtown's stock: an uncategorized product a branch sells (#328).
            if ($index === 0) {
                $this->placeInBranch($product, Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail(), $productData['amount']);
            }
        }
    }
}
