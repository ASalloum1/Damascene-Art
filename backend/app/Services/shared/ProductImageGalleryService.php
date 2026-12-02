<?php

namespace App\Services\shared;

use App\Models\MarketingSceneDraft;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductRequest;
use App\Models\User;
use App\Support\ProductImagePath;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class ProductImageGalleryService
{
    public const MAX_IMAGES = 5;

    /** @param array<int, UploadedFile> $files @return array<int, array<string, mixed>> */
    public function upload(Product $product, array $files, User $actor): array
    {
        $storedPaths = [];

        try {
            return DB::transaction(function () use ($product, $files, $actor, &$storedPaths): array {
                $lockedProduct = $this->lockProduct($product->id);
                $images = $this->seedLegacyPrimary($lockedProduct);
                $this->ensureCapacity($images->count() + count($files));

                foreach ($files as $file) {
                    $path = $file->store('product-images/'.$lockedProduct->id, 'public');
                    if (! is_string($path) || $path === '') {
                        throw new HttpException(503, 'The product image could not be stored.');
                    }
                    $storedPaths[] = $path;

                    $image = ProductImage::query()->create([
                        'product_id' => $lockedProduct->id,
                        'image_path' => $path,
                        'source' => 'uploaded',
                        'is_primary' => $images->isEmpty(),
                        'sort_order' => $images->count(),
                        'created_by_user_id' => $actor->id,
                    ]);
                    $images->push($image);
                    $this->queueIndexMutation($image->id, 'upsert');
                }

                return $this->normalizedGallery($lockedProduct, $images->firstWhere('is_primary', true)?->id);
            });
        } catch (Throwable $exception) {
            foreach ($storedPaths as $path) {
                Storage::disk('public')->delete($path);
            }

            throw $exception;
        }
    }

    /** @return array<int, array<string, mixed>> */
    public function gallery(Product $product): array
    {
        return $this->serializeGallery($this->images($product->id));
    }

    /** @return array<int, array<string, mixed>> */
    public function setPrimary(Product $product, int $imageId): array
    {
        return DB::transaction(function () use ($product, $imageId): array {
            $lockedProduct = $this->lockProduct($product->id);
            $images = $this->seedLegacyPrimary($lockedProduct);
            $selected = $images->firstWhere('id', $imageId);
            if (! $selected) {
                throw new HttpException(404, 'Product image not found.');
            }

            return $this->normalizedGallery($lockedProduct, $selected->id);
        });
    }

    /** @param array<int, int|string> $order @return array<int, array<string, mixed>> */
    public function reorder(Product $product, array $order): array
    {
        return DB::transaction(function () use ($product, $order): array {
            $lockedProduct = $this->lockProduct($product->id);
            $images = $this->seedLegacyPrimary($lockedProduct);
            $ids = array_map('intval', $order);
            $existingIds = $images->pluck('id')->map(fn ($id): int => (int) $id)->all();
            sort($ids);
            $comparableExistingIds = $existingIds;
            sort($comparableExistingIds);

            if ($ids !== $comparableExistingIds || count(array_unique($ids)) !== count($ids)) {
                throw ValidationException::withMessages([
                    'order' => 'Reorder must include every product image exactly once.',
                ]);
            }

            $byId = $images->keyBy('id');
            $requested = collect($order)->map(fn ($id) => $byId->get((int) $id));
            $primaryId = $images->firstWhere('is_primary', true)?->id;
            $requested = $requested
                ->reject(fn (ProductImage $image): bool => (int) $image->id === (int) $primaryId)
                ->prepend($byId->get((int) $primaryId))
                ->filter()
                ->values();

            foreach ($requested as $index => $image) {
                if ($image->sort_order !== $index) {
                    $image->forceFill(['sort_order' => $index])->save();
                }
            }

            return $this->normalizedGallery($lockedProduct, $primaryId);
        });
    }

    /** @return array<int, array<string, mixed>> */
    public function delete(Product $product, int $imageId, ?int $replacementImageId = null): array
    {
        $deletedPath = null;

        $gallery = DB::transaction(function () use ($product, $imageId, $replacementImageId, &$deletedPath): array {
            $lockedProduct = $this->lockProduct($product->id);
            $images = $this->seedLegacyPrimary($lockedProduct);
            $selected = $images->firstWhere('id', $imageId);
            if (! $selected) {
                throw new HttpException(404, 'Product image not found.');
            }
            if ($images->count() <= 1) {
                throw ValidationException::withMessages(['image' => 'A product must keep at least one image.']);
            }

            $replacement = null;
            if ($selected->is_primary) {
                if ($replacementImageId === null) {
                    throw ValidationException::withMessages([
                        'replacement_image_id' => 'Choose a replacement primary image before removing the current primary.',
                    ]);
                }
                $replacement = $images->firstWhere('id', $replacementImageId);
                if (! $replacement || (int) $replacement->id === (int) $selected->id) {
                    throw ValidationException::withMessages(['replacement_image_id' => 'Choose another image in this gallery.']);
                }
            }

            $deletedPath = $selected->image_path;
            $this->queueIndexMutation($selected->id, 'delete');
            $selected->delete();

            return $this->normalizedGallery(
                $lockedProduct,
                $replacement?->id ?? $images->firstWhere('is_primary', true)?->id,
            );
        });

        if (is_string($deletedPath)) {
            DB::afterCommit(function () use ($deletedPath): void {
                $path = ProductImagePath::resolveStoragePath($deletedPath);
                if ($path !== '' && ! preg_match('/^(?:https?:|data:|blob:)/i', $path)
                    && ! ProductImage::query()->where('image_path', $deletedPath)->exists()) {
                    Storage::disk('public')->delete($path);
                }
            });
        }

        return $gallery;
    }

    public function setPrimaryByPath(Product $product, string $value, ?User $actor, string $source = 'uploaded'): ProductImage
    {
        $path = ProductImagePath::resolveStoragePath($value);
        if ($path === '') {
            throw ValidationException::withMessages(['image' => 'Choose a product image.']);
        }

        return DB::transaction(function () use ($product, $path, $actor, $source): ProductImage {
            $lockedProduct = $this->lockProduct($product->id);
            $images = $this->seedLegacyPrimary($lockedProduct);
            $existing = $images->first(fn (ProductImage $image): bool => ProductImagePath::resolveStoragePath($image->image_path) === $path);

            if (! $existing) {
                $this->ensureCapacity($images->count() + 1);
                $existing = ProductImage::query()->create([
                    'product_id' => $lockedProduct->id,
                    'image_path' => $path,
                    'source' => $source,
                    'is_primary' => false,
                    'sort_order' => $images->count(),
                    'created_by_user_id' => $actor?->id,
                ]);
                $this->queueIndexMutation($existing->id, 'upsert');
            }

            $this->normalizedGallery($lockedProduct, $existing->id);

            return $existing->fresh();
        });
    }

    public function addMarketingScene(
        string $path,
        int $productId,
        User $actor,
        ?int $productRequestId = null,
        ?string $marketingDraftId = null,
    ): ProductImage {
        if ($productRequestId === null && $marketingDraftId === null) {
            throw ValidationException::withMessages(['source' => 'A scene needs a product request or marketing draft.']);
        }

        $this->validateSceneOwnership($productId, $productRequestId, $marketingDraftId);
        $existing = $this->findMarketingScene($productRequestId, $marketingDraftId);
        if ($existing) {
            return $existing;
        }

        return DB::transaction(function () use ($path, $productId, $actor, $productRequestId, $marketingDraftId): ProductImage {
            $product = $this->lockProduct($productId);
            $existing = $this->findMarketingScene($productRequestId, $marketingDraftId);
            if ($existing) {
                return $existing;
            }

            $images = $this->seedLegacyPrimary($product);
            $this->ensureCapacity($images->count() + 1);
            $image = ProductImage::query()->create([
                'product_id' => $product->id,
                'image_path' => $path,
                'source' => 'marketing_scene',
                'is_primary' => $images->isEmpty(),
                'sort_order' => $images->count(),
                'source_product_request_id' => $productRequestId,
                'source_marketing_scene_draft_id' => $marketingDraftId,
                'created_by_user_id' => $actor->id,
            ]);
            $this->queueIndexMutation($image->id, 'upsert');
            $this->normalizedGallery($product, $images->isEmpty() ? $image->id : $images->firstWhere('is_primary', true)?->id);

            return $image->fresh();
        });
    }

    /** @return Collection<int, ProductImage> */
    private function seedLegacyPrimary(Product $product): Collection
    {
        $images = $this->images($product->id);
        if ($images->isEmpty() && is_string($product->image) && trim($product->image) !== '') {
            $path = ProductImagePath::resolveStoragePath($product->image);
            $legacy = ProductImage::query()->create([
                'product_id' => $product->id,
                'image_path' => $path,
                'source' => 'uploaded',
                'is_primary' => true,
                'sort_order' => 0,
            ]);
            $this->queueIndexMutation($legacy->id, 'upsert');
            $images->push($legacy);
        }

        return $images;
    }

    /** @return Collection<int, ProductImage> */
    private function images(int $productId): Collection
    {
        return ProductImage::query()
            ->where('product_id', $productId)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();
    }

    /** @param Collection<int, ProductImage> $images @return array<int, array<string, mixed>> */
    private function normalizedGallery(Product $product, ?int $preferredPrimaryId): array
    {
        $images = $this->images($product->id);
        if ($images->isEmpty()) {
            return [];
        }

        $primary = $images->firstWhere('id', $preferredPrimaryId)
            ?? $images->firstWhere('is_primary', true)
            ?? $images->first();
        $ordered = $images
            ->reject(fn (ProductImage $image): bool => (int) $image->id === (int) $primary->id)
            ->prepend($primary)
            ->values();

        foreach ($ordered as $index => $image) {
            $changes = [
                'is_primary' => (int) $image->id === (int) $primary->id,
                'sort_order' => $index,
            ];
            if ($image->is_primary !== $changes['is_primary'] || $image->sort_order !== $index) {
                $image->forceFill($changes)->save();
            }
        }

        $primaryUrl = ProductImagePath::url($primary->image_path);
        if ($product->image !== $primaryUrl) {
            $product->forceFill(['image' => $primaryUrl])->save();
        }

        return $this->serializeGallery($ordered);
    }

    /** @param Collection<int, ProductImage> $images @return array<int, array<string, mixed>> */
    private function serializeGallery(Collection $images): array
    {
        return $images
            ->sortBy([['is_primary', 'desc'], ['sort_order', 'asc'], ['id', 'asc']])
            ->map(fn (ProductImage $image): array => [
                'id' => $image->id,
                'product_id' => $image->product_id,
                'image_path' => $image->image_path,
                'image_url' => ProductImagePath::url($image->image_path),
                'source' => $image->source,
                'is_primary' => (bool) $image->is_primary,
                'sort_order' => (int) $image->sort_order,
                'created_at' => $image->created_at,
            ])
            ->values()
            ->all();
    }

    private function lockProduct(int $productId): Product
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            // SQLite ignores SELECT ... FOR UPDATE. A no-op update obtains the
            // write reservation before we inspect gallery capacity or rows.
            DB::table('products')->where('id', $productId)->update(['image' => DB::raw('image')]);
        }

        return Product::query()->whereKey($productId)->lockForUpdate()->firstOrFail();
    }

    private function ensureCapacity(int $count): void
    {
        if ($count > self::MAX_IMAGES) {
            throw ValidationException::withMessages(['images' => 'A product can have no more than five images.']);
        }
    }

    private function queueIndexMutation(int $imageId, string $action): void
    {
        $outbox = DB::table('product_image_visual_search_outbox')->where('product_image_id', $imageId)->first();
        if ($outbox) {
            DB::table('product_image_visual_search_outbox')->where('product_image_id', $imageId)->update([
                'revision' => $outbox->revision + 1,
                'action' => $action,
                'updated_at' => now(),
            ]);

            return;
        }

        DB::table('product_image_visual_search_outbox')->insert([
            'product_image_id' => $imageId,
            'revision' => 1,
            'action' => $action,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function validateSceneOwnership(int $productId, ?int $productRequestId, ?string $marketingDraftId): void
    {
        if ($productRequestId !== null) {
            $request = ProductRequest::query()->findOrFail($productRequestId);
            $resolvedProductId = $request->resolved_product_id ?? $request->product_id;
            if ((int) $resolvedProductId !== $productId) {
                throw ValidationException::withMessages(['product_request_id' => 'The product request belongs to another product.']);
            }
        }

        if ($marketingDraftId !== null) {
            $draft = MarketingSceneDraft::query()->findOrFail($marketingDraftId);
            if ((int) $draft->product_id !== $productId) {
                throw ValidationException::withMessages(['marketing_draft_id' => 'The marketing draft belongs to another product.']);
            }
        }
    }

    private function findMarketingScene(?int $productRequestId, ?string $marketingDraftId): ?ProductImage
    {
        if ($productRequestId === null && $marketingDraftId === null) {
            return null;
        }

        return ProductImage::query()
            ->when($productRequestId !== null, fn ($query) => $query->where('source_product_request_id', $productRequestId))
            ->when($marketingDraftId !== null, fn ($query) => $query->where('source_marketing_scene_draft_id', $marketingDraftId))
            ->first();
    }
}
