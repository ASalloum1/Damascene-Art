<?php

namespace App\Services\shared;

use App\Http\Resources\Products\ProductImageResource;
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

    public function __construct(private readonly ProductImageCleanupService $cleanupService) {}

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
        // A list has read the images of all its products already.
        return $this->serializeGallery($product->relationLoaded('productImages') ? $product->productImages : $this->images($product->id));
    }

    /** @return array{fingerprint:string,images:array<int,array<string,mixed>>} */
    public function snapshot(Product $product): array
    {
        return $this->snapshotImages($this->images($product->id));
    }

    /** Call inside the request transaction before capturing a proposal baseline. */
    public function lockForGalleryChange(Product $product): Product
    {
        $locked = $this->lockProduct($product->id);
        $this->seedLegacyPrimary($locked);

        return $locked->fresh();
    }

    /**
     * Apply one approved request plan after all private images have been copied
     * to deterministic public paths. The committed request plan reserves this
     * product until its caller marks publication complete.
     *
     * @param  array<string,mixed>  $plan
     * @return array<int,array<string,mixed>>
     */
    public function applyRequestPlan(Product $product, array $plan, int $requestId): array
    {
        $deletedPaths = [];

        return DB::transaction(function () use ($product, $plan, $requestId, &$deletedPaths): array {
            $locked = $this->lockProduct($product->id, $requestId);
            $current = $this->seedLegacyPrimary($locked);
            $currentSnapshot = $this->snapshotImages($current);

            if ($this->requestPlanAlreadyApplied($current, $plan, $requestId)) {
                return $this->normalizedGallery($locked, $current->firstWhere('is_primary', true)?->id);
            }

            $initialGalleryRequestId = (int) ($plan['initial_gallery_request_id'] ?? 0);
            $gateOwnerRequestId = (int) ($locked->pending_initial_gallery_request_id ?? 0);
            if ($initialGalleryRequestId !== $gateOwnerRequestId
                || ($initialGalleryRequestId !== 0 && $initialGalleryRequestId !== $requestId)) {
                throw new HttpException(409, 'The approved request no longer owns the initial gallery publication gate.');
            }

            if (($plan['base_fingerprint'] ?? null) !== $currentSnapshot['fingerprint']) {
                throw new HttpException(409, 'The product gallery changed after this request was approved.');
            }

            $mode = $plan['mode'] ?? 'replace';
            $ordered = $mode === 'append' ? $current->values() : new Collection;
            $existingIds = $current->keyBy('id');
            $primaryId = $current->firstWhere('is_primary', true)?->id;

            foreach ($plan['entries'] ?? [] as $entry) {
                if (isset($entry['product_image_id'])) {
                    $image = $existingIds->get((int) $entry['product_image_id']);
                    if (! $image) {
                        throw new HttpException(409, 'A proposed product image no longer exists.');
                    }
                } else {
                    $path = (string) ($entry['public_path'] ?? '');
                    if ($path === '' || ! Storage::disk('public')->exists($path)) {
                        throw new HttpException(503, 'An approved product image is not available for publication.');
                    }
                    $image = ($entry['source'] ?? null) === 'marketing_scene'
                        ? ProductImage::query()
                            ->where('source_product_request_id', $requestId)
                            ->where('source', 'marketing_scene')
                            ->first()
                        : (is_string($entry['publication_key'] ?? null)
                            ? ProductImage::query()->where('publication_key', $entry['publication_key'])->first()
                            : null);
                    if ($image && (int) $image->product_id !== (int) $locked->id) {
                        throw new HttpException(409, 'An approved image is already attached to another product.');
                    }
                    if ($image && $image->image_path !== $path) {
                        throw new HttpException(409, 'An approved image publication key points to another file.');
                    }
                    if (! $image) {
                        $image = ProductImage::query()->create([
                            'product_id' => $locked->id,
                            'image_path' => $path,
                            'source' => $entry['source'] === 'marketing_scene' ? 'marketing_scene' : 'uploaded',
                            'is_primary' => false,
                            'sort_order' => $ordered->count(),
                            'source_product_request_id' => ($entry['source'] ?? null) === 'marketing_scene' ? $requestId : null,
                            'publication_key' => ($entry['source'] ?? null) === 'uploaded' ? ($entry['publication_key'] ?? null) : null,
                            'created_by_user_id' => $entry['uploaded_by_user_id'] ?? null,
                            'approved_by_user_id' => $plan['approved_by_user_id'] ?? null,
                        ]);
                        $this->queueIndexMutation($image->id, 'upsert');
                    }
                }

                if (! $ordered->contains('id', $image->id)) {
                    $ordered->push($image);
                }
                if ($mode === 'replace' && (bool) ($entry['is_primary'] ?? false)) {
                    $primaryId = $image->id;
                }
                if ($mode === 'append' && (bool) ($entry['is_primary'] ?? false) && $current->isEmpty()) {
                    $primaryId = $image->id;
                }
            }

            $this->ensureCapacity($ordered->count());
            if ($ordered->isEmpty()) {
                throw ValidationException::withMessages(['gallery' => 'A product must keep at least one image.']);
            }
            if ($primaryId === null) {
                $primaryId = $ordered->first()->id;
            }

            $keep = $ordered->keyBy('id');
            foreach ($current as $image) {
                if (! $keep->has($image->id)) {
                    $deletedPaths[] = $image->image_path;
                    $this->queueIndexMutation($image->id, 'delete');
                    $image->delete();
                }
            }
            if ($deletedPaths !== []) {
                $this->cleanupService->queuePublicCatalog($deletedPaths);
            }

            $primary = $ordered->firstWhere('id', $primaryId);
            $ordered = $ordered->values();
            foreach ($ordered as $index => $image) {
                $changes = [
                    'is_primary' => (int) $image->id === (int) $primary->id,
                    'sort_order' => $index,
                ];
                if ($mode === 'replace') {
                    $changes['approved_by_user_id'] = $plan['approved_by_user_id'] ?? null;
                }
                $image->forceFill($changes)->save();
            }
            $productChanges = ['image' => ProductImagePath::url($primary->image_path)];
            if ($initialGalleryRequestId !== 0) {
                $productChanges['pending_initial_gallery_request_id'] = null;
            }
            $locked->forceFill($productChanges)->save();

            return $this->serializeGallery($ordered);
        });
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

    /**
     * Moves one image to `$index` of the staff order (clamped to the gallery), keeping the others
     * in their order and the primary unchanged.
     *
     * @return array<int, array<string, mixed>>
     */
    public function moveImage(Product $product, int $imageId, int $index): array
    {
        $order = collect($this->gallery($product))
            ->pluck('id')
            ->map(fn ($id): int => (int) $id)
            ->reject(fn (int $id): bool => $id === $imageId)
            ->values()
            ->all();
        array_splice($order, max(0, min($index, count($order))), 0, [$imageId]);

        return $this->reorder($product, $order);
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
            $requested = $requested->filter()->values();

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
        return DB::transaction(function () use ($product, $imageId, $replacementImageId): array {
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
                // Without an explicit choice the first remaining image in staff order is promoted.
                $replacement = $replacementImageId === null
                    ? $images->first(fn (ProductImage $image): bool => (int) $image->id !== (int) $selected->id)
                    : $images->firstWhere('id', $replacementImageId);
                if (! $replacement || (int) $replacement->id === (int) $selected->id) {
                    throw ValidationException::withMessages(['replacement_image_id' => 'Choose another image in this gallery.']);
                }
            }

            $deletedPath = $selected->image_path;
            $this->queueIndexMutation($selected->id, 'delete');
            $selected->delete();
            $this->cleanupService->queuePublicCatalog([$deletedPath]);

            return $this->normalizedGallery(
                $lockedProduct,
                $replacement?->id ?? $images->firstWhere('is_primary', true)?->id,
            );
        });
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

        // Staff order is kept as arranged; the primary flag is independent of position.
        $primary = $images->firstWhere('id', $preferredPrimaryId)
            ?? $images->firstWhere('is_primary', true)
            ?? $images->first();
        $ordered = $images->values();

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
            ->sortBy([['sort_order', 'asc'], ['id', 'asc']])
            ->map(fn (ProductImage $image): array => ProductImageResource::make($image)->resolve())
            ->values()
            ->all();
    }

    private function lockProduct(int $productId, ?int $allowedRequestId = null): Product
    {
        if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
            // SQLite ignores SELECT ... FOR UPDATE. A no-op update obtains the
            // write reservation before we inspect gallery capacity or rows.
            DB::table('products')->where('id', $productId)->update(['image' => DB::raw('image')]);
        }

        $product = Product::query()->whereKey($productId)->lockForUpdate()->firstOrFail();
        $reservation = ProductRequest::query()
            ->where('resolved_product_id', $productId)
            ->whereIn('status', ['approved', 'linked'])
            ->get(['id', 'proposal'])
            ->first(fn (ProductRequest $request): bool => ($request->proposal['gallery_publication']['status'] ?? null) === 'pending');

        abort_if($reservation && (int) $reservation->id !== $allowedRequestId, 409, 'A product image request is still being published.');
        if ($allowedRequestId !== null) {
            abort_unless($reservation && (int) $reservation->id === $allowedRequestId, 409, 'The approved product image request is no longer publishable.');
        }

        return $product;
    }

    /** @param Collection<int,ProductImage> $images @return array{fingerprint:string,images:array<int,array<string,mixed>>} */
    private function snapshotImages(Collection $images): array
    {
        $serialized = $this->serializeGallery($images);
        $fingerprint = hash('sha256', json_encode(array_map(
            fn (array $image): array => [(int) $image['id'], (int) $image['sort_order'], (bool) $image['is_primary']],
            $serialized,
        ), JSON_THROW_ON_ERROR));

        return ['fingerprint' => $fingerprint, 'images' => $serialized];
    }

    /** @param Collection<int,ProductImage> $current @param array<string,mixed> $plan */
    private function requestPlanAlreadyApplied(Collection $current, array $plan, int $requestId): bool
    {
        $entries = $plan['entries'] ?? [];
        if ($entries === []) {
            return false;
        }
        $planImages = [];
        foreach ($entries as $entry) {
            $image = isset($entry['product_image_id'])
                ? $current->firstWhere('id', (int) $entry['product_image_id'])
                : (($entry['source'] ?? null) === 'marketing_scene'
                    ? $current->first(fn (ProductImage $image): bool => $image->source === 'marketing_scene' && (int) $image->source_product_request_id === $requestId)
                    : (is_string($entry['publication_key'] ?? null) ? $current->firstWhere('publication_key', $entry['publication_key']) : null));
            if (! $image) {
                return false;
            }
            $planImages[] = $image;
        }

        $planIds = array_map(fn (ProductImage $image): int => (int) $image->id, $planImages);
        $expected = ($plan['mode'] ?? 'replace') === 'append'
            ? $current->reject(fn (ProductImage $image): bool => in_array((int) $image->id, $planIds, true))->concat($planImages)->values()
            : collect($planImages)->values();
        $primary = null;
        foreach ($entries as $index => $entry) {
            if ((bool) ($entry['is_primary'] ?? false)) {
                $primary = $planImages[$index] ?? null;
                break;
            }
        }
        $primary ??= $expected->firstWhere('is_primary', true);
        $primary ??= $expected->first();
        if (! $primary) {
            return false;
        }
        $expected = $expected->values();
        if ($expected->count() !== $current->count()) {
            return false;
        }

        foreach ($expected as $index => $image) {
            $actual = $current->values()->get($index);
            if (! $actual || (int) $actual->id !== (int) $image->id || (int) $actual->sort_order !== $index
                || (bool) $actual->is_primary !== ((int) $image->id === (int) $primary->id)) {
                return false;
            }
        }

        return true;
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

        // The row of a change goes once the index has it, and the index refuses a number it has seen: this one is later than all before it.
        // The real clock, because a demo shop is built in the past and its photos take the numbers of the photos of the shop before it.
        DB::table('product_image_visual_search_outbox')->insert([
            'product_image_id' => $imageId,
            'revision' => time(),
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
