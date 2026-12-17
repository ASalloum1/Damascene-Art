<?php

namespace Database\Seeders;

use App\Models\MarketingSceneDraft;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\Store;
use App\Models\User;
use App\Support\ProductImagePath;
use Database\Seeders\Concerns\PlacesBranchStock;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/** Gallery and private scene fixtures used by the admin and customer E2E stacks. */
class E2EProductGallerySeeder extends Seeder
{
    use PlacesBranchStock;

    public const PRODUCT_NAME = 'E2E Scene Gallery Product';

    public const MARKETING_DRAFT_ID = '8b8b88a2-0da3-4d7d-83cc-33e77aaec1ea';

    public function run(): void
    {
        $admin = User::query()->where('email', 'admin@example.com')->firstOrFail();
        $template = Product::query()->where('name', 'Mosaic Mirror')->firstOrFail();
        $publicPath = 'product-images/e2e-scene-gallery-primary.png';
        $privatePath = 'scenes/marketing-drafts/e2e-scene-gallery-generated.png';
        $fixturePath = dirname(base_path()).'/frontend/Admin-panel/tests/fixtures/product-request.png';
        $bytes = file_get_contents($fixturePath);
        if (! is_string($bytes) || $bytes === '') {
            throw new RuntimeException('The gallery E2E image fixture is missing.');
        }

        Storage::disk('public')->put($publicPath, $bytes);
        Storage::disk('local')->put($privatePath, $bytes);

        $product = Product::query()->firstOrCreate(
            ['name' => self::PRODUCT_NAME],
            [
                'category_id' => $template->category_id,
                'details' => 'Fixture for explicit generated-scene gallery publication.',
                'old_price' => 150,
                'new_price' => 125,
                'amount' => 5,
                'image' => Storage::disk('public')->url($publicPath),
                'status' => 'available',
                'average_rate' => 4.5,
            ],
        );
        if ($product->wasRecentlyCreated) {
            $this->placeInBranch($product, Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail(), 5);
        }

        $primary = ProductImage::query()->firstOrCreate(
            ['product_id' => $product->id, 'image_path' => $publicPath],
            [
                'source' => 'uploaded',
                'is_primary' => true,
                'sort_order' => 0,
                'created_by_user_id' => $admin->id,
            ],
        );
        $product->forceFill(['image' => ProductImagePath::url($primary->image_path)])->save();

        $managerPrimary = ProductImage::query()->firstOrCreate(
            ['product_id' => $template->id, 'image_path' => $publicPath],
            [
                'source' => 'uploaded',
                'is_primary' => true,
                'sort_order' => 0,
                'created_by_user_id' => $admin->id,
            ],
        );
        $template->forceFill(['image' => ProductImagePath::url($managerPrimary->image_path)])->save();
        DB::table('product_image_visual_search_outbox')->insertOrIgnore([
            'product_image_id' => $managerPrimary->id,
            'revision' => 1,
            'action' => 'upsert',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $customerProduct = Product::query()->where('name', 'Copper Tray')->firstOrFail();
        $customerSecondaryPath = 'product-images/e2e-customer-gallery-secondary.png';
        Storage::disk('public')->put($customerSecondaryPath, $bytes);
        $customerPrimary = ProductImage::query()->firstOrCreate(
            ['product_id' => $customerProduct->id, 'image_path' => $publicPath],
            [
                'source' => 'uploaded',
                'is_primary' => true,
                'sort_order' => 0,
                'created_by_user_id' => $admin->id,
            ],
        );
        $customerSecondary = ProductImage::query()->firstOrCreate(
            ['product_id' => $customerProduct->id, 'image_path' => $customerSecondaryPath],
            [
                'source' => 'uploaded',
                'is_primary' => false,
                'sort_order' => 1,
                'created_by_user_id' => $admin->id,
            ],
        );
        foreach ([$customerPrimary, $customerSecondary] as $customerImage) {
            DB::table('product_image_visual_search_outbox')->insertOrIgnore([
                'product_image_id' => $customerImage->id,
                'revision' => 1,
                'action' => 'upsert',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
        $customerProduct->forceFill(['image' => ProductImagePath::url($customerPrimary->image_path)])->save();

        DB::table('product_image_visual_search_outbox')->insertOrIgnore([
            'product_image_id' => $primary->id,
            'revision' => 1,
            'action' => 'upsert',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        MarketingSceneDraft::query()->firstOrCreate(
            ['id' => self::MARKETING_DRAFT_ID],
            [
                'user_id' => $admin->id,
                'product_id' => $product->id,
                'theme_id' => 'damascus',
                'image_path' => $privatePath,
                'status' => 'pending',
            ],
        );
    }
}
