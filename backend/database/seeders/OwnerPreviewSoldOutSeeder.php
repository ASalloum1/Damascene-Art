<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\ProductImage;
use App\Models\RateFeedbackProduct;
use App\Models\WishList;
use App\Support\ProductImagePath;
use Illuminate\Database\Seeder;

/**
 * Preview data for the owner's pick of the sold-out section and page (#375): visible products
 * without online stock, one of them with a gallery and reviews, and two saved by
 * customer1@example.com. The customer E2E stack runs it only when OWNER_PREVIEW_SEED=1;
 * E2E runs never set it. CatalogSeeder has already put these images on the public disk.
 */
class OwnerPreviewSoldOutSeeder extends Seeder
{
    /** The product every ready-made link opens. */
    public const FEATURED = 'صينية نحاس محفورة يدوياً';

    /** name => [English name, category, price, days since it was added, images, description] */
    private const PRODUCTS = [
        'علبة مجوهرات مطعّمة بالصدف' => ['Mother-of-pearl jewelry box', 'ديكور يدوي', 140, 20, ['wooden-box.jpg'], 'علبة من خشب الجوز مطعّمة بالصدف الطبيعي، مبطّنة بالمخمل من الداخل.'],
        'مرآة موزاييك دائرية' => ['Round mosaic mirror', 'ديكور يدوي', 165, 18, ['mosaic-mirror.jpg'], 'مرآة بإطار من الموزاييك الخشبي، قطرها 60 سم.'],
        'فانوس نحاسي كبير' => ['Large brass lantern', 'هدايا تقليدية', 130, 16, ['damascus-lantern.jpg'], 'فانوس من النحاس المخرّم يدوياً بارتفاع 55 سم.'],
        'مزهرية خزف زرقاء' => ['Blue ceramic vase', 'إكسسوارات منزلية', 60, 14, ['ceramic-vase.jpg'], null],
        'معلّقة جدارية من البروكار' => ['Brocade wall hanging', 'إكسسوارات منزلية', 95, 12, ['wall-hanging.jpg'], 'معلّقة من البروكار الدمشقي بخيوط مذهّبة.'],
        'سلة هدايا العيد' => ['Eid gift basket', 'مجموعة موسمية', 110, 10, ['gift-basket.jpg'], 'سلة تضم شموعاً وصحناً نحاسياً صغيراً وعلبة خشبية.'],
        'طقم شموع بالعنبر' => ['Amber candle set', 'مجموعة موسمية', 38, 8, ['ramadan-candle-set.jpg'], 'ثلاث شموع معطّرة بالعنبر.'],
        'صندوق خشبي للشاي' => ['Wooden tea box', 'ديكور يدوي', 72, 6, ['wooden-box.jpg'], 'صندوق من خشب الزان بستة أقسام.'],
        'إبريق نحاس للضيافة' => ['Brass serving jug', 'هدايا تقليدية', 88, 4, ['copper-tray.jpg'], 'إبريق نحاسي بنقوش نباتية.'],
        self::FEATURED => ['Hand-engraved copper tray', 'هدايا تقليدية', 120, 2, ['copper-tray.jpg', 'damascus-lantern.jpg', 'gift-basket.jpg'], "صينية من النحاس الأحمر محفورة يدوياً بنقوش دمشقية، قطرها 45 سم وحافتها مرفوعة لتسهيل حملها.\nتصلح لتقديم الضيافة أو للزينة على الحائط، وتُنظَّف بقطعة قماش جافة."],
    ];

    private const REVIEWS = [
        'highlight-one@example.com' => [5, 'النقش دقيق جداً ولون النحاس جميل، صارت أول ما يلفت النظر في الصالون.', 'شكراً لك، يسعدنا أنها أعجبتك.'],
        'highlight-two@example.com' => [4, 'جودة ممتازة، وكنت أتمنى أن تكون أكبر قليلاً.', null],
        'highlight-three@example.com' => [5, null, null],
    ];

    private const SAVED = [self::FEATURED, 'مزهرية خزف زرقاء'];

    public function run(): void
    {
        foreach (self::PRODUCTS as $name => [$english, $category, $price, $days, $images, $details]) {
            $product = Product::query()->firstOrNew(['name' => $name]);
            $product->forceFill([
                'name_en' => $english,
                'category_id' => Category::query()->where('name', $category)->firstOrFail()->id,
                'details' => $details,
                'old_price' => $price,
                'amount' => 0,
                'image' => ProductImagePath::url($images[0]),
                'status' => 'available',
                'created_at' => now()->subDays($days),
            ])->save();
            foreach ($images as $order => $path) {
                ProductImage::query()->firstOrCreate(
                    ['product_id' => $product->id, 'image_path' => $path],
                    ['source' => 'uploaded', 'is_primary' => $order === 0, 'sort_order' => $order],
                );
            }
        }

        // The E2E fixture has no photo, so the preview lists it last.
        Product::query()->where('name', 'E2E Sold Out Teapot')->update(['created_at' => now()->subYear()]);

        $featured = Product::query()->where('name', self::FEATURED)->firstOrFail();
        foreach (self::REVIEWS as $email => [$rate, $feedback, $reply]) {
            $this->review($featured, $this->customer($email), $rate, $feedback, $reply);
        }

        $saver = $this->customer(OwnerPreviewCustomerSeeder::CUSTOMER_EMAIL);
        foreach (Product::query()->whereIn('name', self::SAVED)->pluck('id') as $productId) {
            WishList::query()->firstOrCreate(['customer_id' => $saver->id, 'products_id' => $productId]);
        }

        $this->command?->info("[owner-preview] sold-out page: /products/{$featured->id}");
    }

    private function customer(string $email): Customer
    {
        return Customer::query()->whereHas('user', fn ($query) => $query->where('email', $email))->firstOrFail();
    }

    /** A review shows only from a customer who received the product, so their finished order gets its line. */
    private function review(Product $product, Customer $customer, int $rate, ?string $feedback, ?string $reply): void
    {
        $order = Cart::query()->where('customer_id', $customer->id)->where('status', 'completed')->firstOrFail();
        ProductCart::query()->firstOrCreate(['cart_id' => $order->id, 'product_id' => $product->id], [
            'count' => 1,
            'sum_price' => $product->old_price,
            'product_snapshot' => ['product_id' => $product->id, 'name' => $product->name, 'image' => $product->image, 'price' => $product->old_price],
        ]);
        RateFeedbackProduct::query()->updateOrCreate(['customer_id' => $customer->id, 'product_id' => $product->id], [
            'feedback' => $feedback,
            'rate' => $rate,
            'status' => 'published',
            'submitted_at' => now()->subDays($rate),
            'public_reply' => $reply,
            'public_reply_at' => $reply ? now()->subDay() : null,
        ]);
    }
}
