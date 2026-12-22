<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\Store;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Pending branch requests that suggest a category (#326), for the Admin-panel E2E stack only.
 * It runs after E2ECategoriesSeeder, whose catalog-wide categories it names, and after every
 * other request seeder, so the request numbers earlier tests rely on stay the same.
 */
class E2EProductRequestCategorySeeder extends Seeder
{
    public function run(): void
    {
        $requester = User::query()->where('email', 'manager1@example.com')->firstOrFail();
        $requesterName = trim($requester->first_name.' '.$requester->last_name);
        $store = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $pending = fn (array $request): ProductRequest => ProductRequest::query()->create([
            'status' => 'pending',
            'requester_id' => $requester->id,
            'requester_name' => $requesterName,
            'store_id' => $store->id,
            ...$request,
        ]);

        // The suggestion is an inactive category, shown with «موقف».
        $pending([
            'type' => 'addition',
            'quantity' => 2,
            'proposal' => [
                'name' => 'مفرش طاولة دامسكو مطرّز، 180 سم',
                'details' => 'بروكار دمشقي بخيوط ذهبية، حواف مطرّزة يدوياً.',
                'price' => 140,
                'category_id' => Category::query()->where('name', 'أقمشة دامسكو')->firstOrFail()->id,
            ],
        ]);

        // The branch left the new product «غير مصنف».
        $pending([
            'type' => 'addition',
            'quantity' => 1,
            'proposal' => [
                'name' => 'سجادة صلاة حرير دمشقية',
                'details' => 'حرير طبيعي بنقشة المسجد الأموي، 70 × 110 سم.',
                'price' => 95,
                'category_id' => null,
            ],
        ]);

        // A card edit that moves the product to another category.
        $product = Product::query()->where('name', 'مرآة خشب مطعّمة بالصدف، 50 سم')->firstOrFail();
        $pending([
            'type' => 'modification',
            'product_id' => $product->id,
            'proposal' => [
                'name' => $product->name,
                'details' => $product->details,
                'price' => (float) $product->new_price,
                'category_id' => Category::query()->where('name', 'إكسسوارات تراثية')->firstOrFail()->id,
            ],
        ]);
    }
}
