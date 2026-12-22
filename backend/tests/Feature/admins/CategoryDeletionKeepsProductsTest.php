<?php

namespace Tests\Feature\admins;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductImage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * No product is ever deleted with its category (#320 story 16): the database
 * itself leaves the product «غير مصنف», whatever path deletes the category row.
 */
class CategoryDeletionKeepsProductsTest extends TestCase
{
    use RefreshDatabase;

    public function test_deleting_a_category_row_directly_leaves_its_products_uncategorized(): void
    {
        $category = Category::create(['name' => 'نحاسيات']);
        $product = $this->createProductIn($category);

        DB::table('categories')->where('id', $category->id)->delete();

        $this->assertDatabaseHas('products', ['id' => $product->id, 'category_id' => null]);
        $this->assertDatabaseHas('product_images', ['product_id' => $product->id]);
    }

    private function createProductIn(Category $category): Product
    {
        $product = Product::create([
            'category_id' => $category->id,
            'name' => 'صينية نحاس محفورة',
            'old_price' => 100,
            'new_price' => 90,
            'amount' => 5,
            'status' => 'active',
        ]);
        ProductImage::create(['product_id' => $product->id, 'image_path' => 'products/tray.jpg', 'sort_order' => 0]);

        return $product;
    }
}
