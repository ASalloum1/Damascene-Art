<?php

use App\Support\ProductImagePath;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('product_images', function (Blueprint $table): void {
            $table->string('source', 32)->default('marketing_scene');
            $table->boolean('is_primary')->default(false);
            $table->unsignedInteger('sort_order')->default(0);
            $table->index(['product_id', 'sort_order', 'id'], 'product_images_gallery_order_index');
        });

        $this->backfillProductGalleries();
    }

    public function down(): void
    {
        Schema::table('product_images', function (Blueprint $table): void {
            $table->dropIndex('product_images_gallery_order_index');
            $table->dropColumn(['source', 'is_primary', 'sort_order']);
        });
    }

    private function backfillProductGalleries(): void
    {
        DB::table('products')->select(['id', 'image'])->orderBy('id')->chunkById(200, function ($products): void {
            foreach ($products as $product) {
                $images = DB::table('product_images')
                    ->where('product_id', $product->id)
                    ->orderBy('id')
                    ->get();

                if ($images->count() > 5) {
                    Log::warning('Product image gallery migration found more than five historical images.', [
                        'product_id' => $product->id,
                        'image_count' => $images->count(),
                    ]);
                }

                $firstByPath = [];
                $provenanceByPath = [];
                foreach ($images as $image) {
                    $path = ProductImagePath::resolveStoragePath((string) $image->image_path);
                    $provenance = json_encode([
                        $image->source_product_request_id,
                        $image->source_marketing_scene_draft_id,
                    ], JSON_THROW_ON_ERROR);
                    if (isset($provenanceByPath[$path]) && $provenanceByPath[$path] !== $provenance) {
                        throw new RuntimeException(sprintf(
                            'Conflicting product image provenance for product %s and path %s.',
                            $product->id,
                            $path,
                        ));
                    }
                    $firstByPath[$path] ??= $image->id;
                    $provenanceByPath[$path] = $provenance;
                }

                $primaryId = null;
                $legacyImage = is_string($product->image) ? trim($product->image) : '';
                if ($legacyImage !== '') {
                    $path = ProductImagePath::resolveStoragePath($legacyImage);
                    $primaryId = $firstByPath[$path] ?? null;
                    if ($primaryId === null) {
                        $primaryId = DB::table('product_images')->insertGetId([
                            'product_id' => $product->id,
                            'image_path' => $path,
                            'source' => 'uploaded',
                            'is_primary' => true,
                            'sort_order' => 0,
                            'source_product_request_id' => null,
                            'source_marketing_scene_draft_id' => null,
                            'created_by_user_id' => null,
                            'created_at' => now(),
                            'updated_at' => now(),
                        ]);
                        $firstByPath[$path] = $primaryId;
                        $images->push((object) ['id' => $primaryId, 'image_path' => $path, 'source' => 'uploaded']);
                    }
                } elseif ($images->isNotEmpty()) {
                    $primaryId = $images->first()->id;
                } else {
                    Log::warning('Product image gallery migration found a product without an image.', [
                        'product_id' => $product->id,
                    ]);
                }

                $ordered = $images
                    ->sortBy('id')
                    ->reject(fn (object $image): bool => (int) $image->id === (int) $primaryId)
                    ->prepend($images->firstWhere('id', $primaryId))
                    ->filter()
                    ->values();

                foreach ($ordered as $order => $image) {
                    $existing = DB::table('product_images')->where('id', $image->id)->first();
                    $source = $existing?->source ?? ($image->source ?? 'marketing_scene');
                    if ($source !== 'uploaded') {
                        $source = 'marketing_scene';
                    }

                    DB::table('product_images')->where('id', $image->id)->update([
                        'source' => $source,
                        'is_primary' => (int) $image->id === (int) $primaryId,
                        'sort_order' => $order,
                    ]);
                }

                if ($primaryId !== null) {
                    $primaryPath = DB::table('product_images')->where('id', $primaryId)->value('image_path');
                    DB::table('products')->where('id', $product->id)->update([
                        'image' => ProductImagePath::url((string) $primaryPath),
                    ]);
                }
            }
        });
    }
};
