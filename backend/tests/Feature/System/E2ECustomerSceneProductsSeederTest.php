<?php

namespace Tests\Feature\System;

use App\Models\Product;
use Database\Seeders\E2ECustomerSceneProductsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** The home page of the customer E2E shop has all its scenes (#402). */
class E2ECustomerSceneProductsSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_sells_every_product_that_has_a_scene_on_the_home_page(): void
    {
        Storage::fake('public');
        $this->seed();
        $this->seed(E2ECustomerSceneProductsSeeder::class);

        // The site's own list, by both names, so a corrected name there does not empty the test shop's home page.
        $source = file_get_contents(dirname(base_path()).'/frontend/customer-guest/src/pieces/products.ts');
        preg_match_all("/^  '?[a-z-]+'?: \['([^']+)', '([^']+)'\],$/mu", $source, $scenes);
        $this->assertNotEmpty($scenes[1]);
        $this->assertEqualsCanonicalizing(
            array_unique($scenes[1]),
            array_keys(E2ECustomerSceneProductsSeeder::PRODUCTS),
        );

        $this->assertSame([], DB::select('PRAGMA foreign_key_check'));
        foreach (array_unique($scenes[2]) as $at => $englishName) {
            $product = Product::query()->customerVisible()->where('name', $scenes[1][$at])->sole();
            $this->assertSame($englishName, $product->name_en);
            Storage::disk('public')->assertExists('product-images/'.basename($product->image));
        }
    }
}
