<?php

namespace App\Services\backoffice;

use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\User;
use App\Services\shared\ProductImageCleanupService;
use App\Services\shared\ProductImageGalleryService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class ProductRequestGalleryService
{
    public function __construct(
        private readonly ProductImageGalleryService $galleryService,
        private readonly ProductImageCleanupService $cleanupService,
    ) {}

    /** @param array<int,UploadedFile> $files @return array<string,mixed> */
    public function storeProposalGallery(ProductRequest $request, ?Product $product, User $actor, mixed $manifest, array $files, ?array $prior = null, ?array &$storedPaths = null): array
    {
        $storedPaths ??= [];
        $manifest = $this->decodeManifest($manifest);
        $expectedRevision = (int) ($prior['revision'] ?? 0);
        if ($manifest['revision'] !== $expectedRevision) {
            throw new HttpException(409, 'The product gallery proposal changed. Refresh it before continuing.');
        }
        $snapshot = $product
            ? $this->galleryService->snapshot($product)
            : ['fingerprint' => hash('sha256', '[]'), 'images' => []];
        $baseline = $prior['baseline'] ?? array_map(fn (array $image): array => [
            'product_image_id' => (int) $image['id'],
            'sort_order' => (int) $image['sort_order'],
            'is_primary' => (bool) $image['is_primary'],
            'source' => $image['source'],
            'uploaded_by_user_id' => $image['created_by_user_id'] ?? null,
        ], $snapshot['images']);
        $fingerprint = $prior['base_fingerprint'] ?? $snapshot['fingerprint'];

        if ($product && $fingerprint !== $snapshot['fingerprint']) {
            throw new HttpException(409, 'The product gallery changed while this request was being edited. Refresh the request and try again.');
        }
        $manifestFingerprint = $manifest['base_fingerprint'] ?? null;
        $newProductEmptyBaseline = $product === null && $fingerprint === hash('sha256', '[]') && $manifestFingerprint === null;
        if (! $newProductEmptyBaseline && $manifestFingerprint !== $fingerprint) {
            throw new HttpException(409, 'The product gallery proposal is based on an outdated gallery.');
        }

        $baselineById = collect($baseline)->keyBy(fn (array $image): int => (int) $image['product_image_id']);
        $priorById = collect($prior['entries'] ?? [])->keyBy('draft_image_id');
        $seenExisting = [];
        $seenDrafts = [];
        $seenFiles = [];
        $entries = [];
        $scene = $request->proposal['marketing_scene'] ?? null;

        if (count($files) > ProductImageGalleryService::MAX_IMAGES) {
            $this->invalid('images', 'Upload no more than five images.');
        }

        foreach ($manifest['entries'] ?? [] as $index => $entry) {
            if (! is_array($entry)) {
                $this->invalid('gallery', 'The image gallery is invalid.');
            }
            $removed = (bool) ($entry['removed'] ?? false);
            $primary = (bool) ($entry['is_primary'] ?? false);
            $normalized = [
                'sort_order' => (int) $index,
                'is_primary' => $primary,
                'removed' => $removed,
            ];

            if (isset($entry['product_image_id'])) {
                $imageId = (int) $entry['product_image_id'];
                $baseImage = $baselineById->get($imageId);
                if (! $baseImage || isset($seenExisting[$imageId])) {
                    $this->invalid('gallery', 'The request contains an image from another product.');
                }
                $seenExisting[$imageId] = true;
                $normalized += [
                    'product_image_id' => $imageId,
                    'source' => $baseImage['source'],
                    'uploaded_by_user_id' => $baseImage['uploaded_by_user_id'],
                    'status' => $removed ? 'deleted' : null,
                ];
            } elseif (isset($entry['draft_image_id'])) {
                $draftId = (string) $entry['draft_image_id'];
                $draft = $priorById->get($draftId);
                $sceneDraft = is_array($scene) && ($scene['draft_image_id'] ?? null) === $draftId ? $scene : null;
                if (! $draft && ! $sceneDraft) {
                    $this->invalid('gallery', 'The request contains an unknown draft image.');
                }
                if (isset($seenDrafts[$draftId])) {
                    $this->invalid('gallery', 'The same image cannot appear twice.');
                }
                $seenDrafts[$draftId] = true;
                $source = $draft['source'] ?? 'marketing_scene';
                $normalized += [
                    'draft_image_id' => $draftId,
                    'private_path' => $draft['private_path'] ?? $sceneDraft['path'],
                    'source' => $source,
                    'uploaded_by_user_id' => $draft['uploaded_by_user_id'] ?? $sceneDraft['generated_by_user_id'] ?? $actor->id,
                    'status' => $removed ? 'deleted' : 'added',
                ];
            } elseif (array_key_exists('new_image_index', $entry)) {
                $fileIndex = (int) $entry['new_image_index'];
                if (! array_key_exists($fileIndex, $files) || isset($seenFiles[$fileIndex])) {
                    $this->invalid('gallery', 'Every uploaded image must appear once in the gallery.');
                }
                $seenFiles[$fileIndex] = true;
                $draftId = (string) Str::uuid();
                $normalized += [
                    'draft_image_id' => $draftId,
                    'new_image_index' => $fileIndex,
                    'source' => 'uploaded',
                    'uploaded_by_user_id' => $actor->id,
                    'status' => 'added',
                ];
            } else {
                $this->invalid('gallery', 'Choose an existing image or upload a new one.');
            }

            $entries[] = $normalized;
        }

        $baseIds = $baselineById->keys()->map(fn ($id): int => (int) $id)->sort()->values()->all();
        $seenIds = array_map('intval', array_keys($seenExisting));
        sort($seenIds);
        if ($baseIds !== $seenIds || count($seenFiles) !== count($files)) {
            $this->invalid('gallery', 'Keep every existing image in the proposal and use each uploaded image once.');
        }

        $active = array_values(array_filter($entries, fn (array $entry): bool => ! $entry['removed']));
        if (count($active) < 1 || count($active) > ProductImageGalleryService::MAX_IMAGES) {
            $this->invalid('gallery', 'Keep between one and five active images.');
        }
        if (count(array_filter($active, fn (array $entry): bool => $entry['is_primary'])) !== 1) {
            $this->invalid('gallery', 'Choose exactly one primary image.');
        }

        $primaryIndex = array_key_first(array_filter($entries, fn (array $entry): bool => ! $entry['removed'] && $entry['is_primary']));
        if ($primaryIndex !== null && $primaryIndex !== 0) {
            $primaryEntry = $entries[$primaryIndex];
            array_splice($entries, $primaryIndex, 1);
            array_unshift($entries, $primaryEntry);
        }
        foreach ($entries as $index => &$entry) {
            $entry['sort_order'] = $index;
        }
        unset($entry);

        $baselineOrder = array_map(fn (array $image): int => (int) $image['product_image_id'], array_values($baseline));
        $proposedExistingOrder = array_values(array_map(
            fn (array $entry): int => (int) $entry['product_image_id'],
            array_filter($entries, fn (array $entry): bool => isset($entry['product_image_id'])),
        ));
        $changed = count($proposedExistingOrder) !== count($baselineOrder)
            || $proposedExistingOrder !== $baselineOrder
            || count(array_filter($entries, fn (array $entry): bool => isset($entry['draft_image_id']))) > 0
            || count(array_filter($entries, fn (array $entry): bool => (bool) $entry['removed'])) > 0;
        if (! $changed) {
            $baselinePrimary = collect($baseline)->firstWhere('is_primary', true);
            $proposalPrimary = collect($entries)->first(fn (array $entry): bool => ! $entry['removed'] && $entry['is_primary']);
            $changed = (int) ($baselinePrimary['product_image_id'] ?? 0) !== (int) ($proposalPrimary['product_image_id'] ?? 0);
        }

        foreach ($entries as &$entry) {
            if (! array_key_exists('new_image_index', $entry)) {
                continue;
            }
            $file = $files[$entry['new_image_index']];
            $path = $file->storeAs(
                'product-request-drafts/'.$request->id,
                $entry['draft_image_id'].'.'.$file->guessExtension(),
                'local',
            );
            if (! is_string($path) || $path === '') {
                throw new HttpException(503, 'The product image could not be stored privately.');
            }
            $storedPaths[] = $path;
            $entry['private_path'] = $path;
            unset($entry['new_image_index']);
        }
        unset($entry);

        $newPaths = array_column(array_filter($entries, fn (array $entry): bool => isset($entry['private_path'])), 'private_path');
        if (isset($prior['entries'])) {
            $kept = array_flip($newPaths);
            foreach ($prior['entries'] as $oldEntry) {
                if (isset($oldEntry['private_path']) && ! isset($kept[$oldEntry['private_path']])) {
                    $oldPath = $oldEntry['private_path'];
                    $this->cleanupService->queue([$oldPath]);
                }
            }
        }

        return [
            'revision' => (int) ($prior['revision'] ?? 0) + 1,
            'base_fingerprint' => $fingerprint,
            'baseline' => array_values($baseline),
            'entries' => $entries,
            'changed' => $changed,
        ];
    }

    /** @param array<string,mixed> $proposal @return array<string,mixed> */
    public function addMarketingScene(ProductRequest $request, User $actor, array $proposal): array
    {
        $scene = $proposal['marketing_scene'] ?? null;
        if (! is_array($scene) || ! is_string($scene['path'] ?? null) || ! Storage::disk('local')->exists($scene['path'])) {
            throw ValidationException::withMessages(['scene' => 'Generate a marketing scene before adding it to the gallery.']);
        }
        $gallery = $proposal['gallery'] ?? null;
        if (! is_array($gallery)) {
            $product = $request->resolvedProduct ?? $request->product;
            $snapshot = $product ? $this->galleryService->snapshot($product) : ['fingerprint' => hash('sha256', '[]'), 'images' => []];
            $gallery = [
                'revision' => 0,
                'base_fingerprint' => $snapshot['fingerprint'],
                'baseline' => array_map(fn (array $image): array => [
                    'product_image_id' => (int) $image['id'],
                    'sort_order' => (int) $image['sort_order'],
                    'is_primary' => (bool) $image['is_primary'],
                    'source' => $image['source'],
                    'uploaded_by_user_id' => $image['created_by_user_id'] ?? null,
                ], $snapshot['images']),
                'entries' => array_map(fn (array $image): array => [
                    'product_image_id' => (int) $image['id'],
                    'source' => $image['source'],
                    'sort_order' => (int) $image['sort_order'],
                    'is_primary' => (bool) $image['is_primary'],
                    'removed' => false,
                    'status' => null,
                    'uploaded_by_user_id' => $image['created_by_user_id'] ?? null,
                ], $snapshot['images']),
                'changed' => false,
            ];
        }
        if (collect($gallery['entries'] ?? [])->contains(fn (array $entry): bool => ($entry['draft_image_id'] ?? null) === ($scene['draft_image_id'] ?? null))) {
            return $proposal;
        }
        $active = array_filter($gallery['entries'] ?? [], fn (array $entry): bool => ! ($entry['removed'] ?? false));
        if (count($active) >= ProductImageGalleryService::MAX_IMAGES) {
            throw ValidationException::withMessages(['gallery' => 'Remove an image before adding the marketing scene.']);
        }

        $gallery['entries'][] = [
            'draft_image_id' => $scene['draft_image_id'],
            'private_path' => $scene['path'],
            'source' => 'marketing_scene',
            'uploaded_by_user_id' => $scene['generated_by_user_id'] ?? $actor->id,
            'status' => 'added',
            'removed' => false,
            'is_primary' => count($active) === 0,
            'sort_order' => count($gallery['entries']),
        ];
        if (count($active) === 0) {
            $gallery['entries'][array_key_last($gallery['entries'])]['is_primary'] = true;
            $gallery['entries'] = array_merge([array_pop($gallery['entries'])], $gallery['entries']);
        }
        $gallery['changed'] = true;
        $gallery['revision'] = (int) ($gallery['revision'] ?? 0) + 1;
        $proposal['gallery'] = $gallery;

        return $proposal;
    }

    /** @param array<int,UploadedFile> $reviewFiles @param array<string,mixed>|null $reviewManifest @return array<string,mixed>|null */
    public function preparePublication(ProductRequest $request, Product $product, User $reviewer, mixed $reviewManifest, array $reviewFiles, bool $appendScene = false, ?array &$storedPaths = null): ?array
    {
        $proposal = $request->proposal ?? [];
        if ($appendScene) {
            $scene = $proposal['marketing_scene'] ?? null;
            if (! is_array($scene) || ! is_string($scene['path'] ?? null)) {
                return null;
            }
            $product = $this->galleryService->lockForGalleryChange($product);
            $snapshot = $this->galleryService->snapshot($product);
            if (count($snapshot['images']) >= ProductImageGalleryService::MAX_IMAGES) {
                throw ValidationException::withMessages(['approve_scene' => 'The linked product gallery has no room for this scene.']);
            }

            return [
                'generation' => (string) Str::uuid(),
                'status' => 'pending',
                'mode' => 'append',
                'request_revision' => (int) ($proposal['gallery']['revision'] ?? 0),
                'base_fingerprint' => $snapshot['fingerprint'],
                'approved_by_user_id' => $reviewer->id,
                'entries' => [[
                    'draft_image_id' => $scene['draft_image_id'],
                    'private_path' => $scene['path'],
                    'public_path' => 'product-images/'.$product->id.'/requests/'.$scene['draft_image_id'].'.'.(pathinfo($scene['path'], PATHINFO_EXTENSION) ?: 'img'),
                    'source' => 'marketing_scene',
                    'uploaded_by_user_id' => $scene['generated_by_user_id'] ?? $request->requester_id,
                    'publication_key' => $scene['draft_image_id'],
                    'is_primary' => false,
                ]],
            ];
        }

        $gallery = $proposal['gallery'] ?? null;
        if ($reviewManifest !== null) {
            $product = $this->galleryService->lockForGalleryChange($product);
            $gallery = $this->storeProposalGallery($request, $product, $reviewer, $reviewManifest, $reviewFiles, is_array($gallery) ? $gallery : null, $storedPaths);
            $proposal['gallery'] = $gallery;
            $request->forceFill(['proposal' => $proposal])->save();
        }
        if (! is_array($gallery)) {
            return null;
        }

        $product = $this->galleryService->lockForGalleryChange($product);
        $snapshot = $this->galleryService->snapshot($product);
        if (($gallery['base_fingerprint'] ?? null) !== $snapshot['fingerprint']) {
            throw new HttpException(409, 'The product gallery changed after this request was submitted. Review the current gallery and try again.');
        }
        if (! ($gallery['changed'] ?? false)) {
            return null;
        }
        $initialGalleryRequestId = $product->pending_initial_gallery_request_id === null
            ? null
            : (int) $product->pending_initial_gallery_request_id;
        if ($initialGalleryRequestId !== null && $initialGalleryRequestId !== (int) $request->id) {
            throw new HttpException(409, 'The initial product gallery is reserved for another request.');
        }
        $active = array_values(array_filter($gallery['entries'], fn (array $entry): bool => ! ($entry['removed'] ?? false)));
        if (count($active) < 1 || count($active) > ProductImageGalleryService::MAX_IMAGES) {
            throw ValidationException::withMessages(['gallery' => 'Keep between one and five active images.']);
        }
        if (count(array_filter($active, fn (array $entry): bool => (bool) ($entry['is_primary'] ?? false))) !== 1) {
            throw ValidationException::withMessages(['gallery' => 'Choose exactly one primary image.']);
        }

        $planEntries = [];
        foreach ($active as $entry) {
            if (isset($entry['product_image_id'])) {
                $planEntries[] = [
                    'product_image_id' => (int) $entry['product_image_id'],
                    'is_primary' => (bool) $entry['is_primary'],
                ];

                continue;
            }
            $privatePath = (string) ($entry['private_path'] ?? '');
            $draftId = (string) ($entry['draft_image_id'] ?? '');
            if ($privatePath === '' || $draftId === '' || ! Storage::disk('local')->exists($privatePath)) {
                throw new HttpException(422, 'A proposed image is no longer available.');
            }
            $extension = pathinfo($privatePath, PATHINFO_EXTENSION) ?: 'img';
            $publicPath = 'product-images/'.$product->id.'/requests/'.$draftId.'.'.$extension;
            $planEntries[] = [
                'draft_image_id' => $draftId,
                'private_path' => $privatePath,
                'public_path' => $publicPath,
                'source' => $entry['source'],
                'uploaded_by_user_id' => $entry['uploaded_by_user_id'] ?? $request->requester_id,
                'publication_key' => $draftId,
                'is_primary' => (bool) $entry['is_primary'],
            ];
        }

        return [
            'generation' => (string) Str::uuid(),
            'status' => 'pending',
            'mode' => 'replace',
            'request_revision' => (int) ($gallery['revision'] ?? 0),
            'base_fingerprint' => $gallery['base_fingerprint'],
            'approved_by_user_id' => $reviewer->id,
            'initial_gallery_request_id' => $initialGalleryRequestId,
            'entries' => $planEntries,
        ];
    }

    public function publish(int $requestId, User $reviewer): ProductRequest
    {
        $request = ProductRequest::query()->with(['store', 'product', 'resolvedProduct'])->findOrFail($requestId);
        $proposal = $request->proposal ?? [];
        $plan = $proposal['gallery_publication'] ?? null;
        if (! is_array($plan) || ($plan['status'] ?? null) !== 'pending') {
            return $request;
        }
        $product = $request->resolvedProduct ?? $request->product;
        if (! $product) {
            return $request;
        }

        try {
            foreach ($plan['entries'] as $entry) {
                if (! isset($entry['private_path'])) {
                    continue;
                }
                if (! Storage::disk('local')->exists($entry['private_path'])) {
                    throw new HttpException(503, 'An approved private product image is not available.');
                }
                if (! Storage::disk('public')->exists($entry['public_path'])) {
                    $bytes = Storage::disk('local')->get($entry['private_path']);
                    if (! Storage::disk('public')->put($entry['public_path'], $bytes)) {
                        throw new HttpException(503, 'An approved product image could not be published.');
                    }
                }
            }

            $this->galleryService->applyRequestPlan($product, $plan, $requestId);
        } catch (Throwable $exception) {
            Log::warning('ProductRequestGalleryService::publish could not activate the approved gallery.', [
                'product_request_id' => $requestId,
                'user_id' => $reviewer->id,
                'exception' => $exception::class,
            ]);

            return $request->fresh(['store', 'product', 'resolvedProduct']);
        }

        DB::transaction(function () use ($requestId, $plan, $product): void {
            $locked = ProductRequest::query()->whereKey($requestId)->lockForUpdate()->firstOrFail();
            $proposal = $locked->proposal ?? [];
            if (($proposal['gallery_publication']['generation'] ?? null) !== ($plan['generation'] ?? null)) {
                return;
            }
            $privatePaths = array_values(array_filter(array_map(
                fn (array $entry): mixed => $entry['private_path'] ?? null,
                $proposal['gallery']['entries'] ?? [],
            ), 'is_string'));
            $snapshot = $this->galleryService->snapshot($product->fresh());
            $proposal['gallery'] = [
                'revision' => (int) ($proposal['gallery']['revision'] ?? 0) + 1,
                'base_fingerprint' => $snapshot['fingerprint'],
                'baseline' => array_map(fn (array $image): array => [
                    'product_image_id' => (int) $image['id'],
                    'sort_order' => (int) $image['sort_order'],
                    'is_primary' => (bool) $image['is_primary'],
                    'source' => $image['source'],
                    'uploaded_by_user_id' => $image['created_by_user_id'] ?? null,
                ], $snapshot['images']),
                'entries' => array_map(fn (array $image): array => [
                    'product_image_id' => (int) $image['id'],
                    'sort_order' => (int) $image['sort_order'],
                    'is_primary' => (bool) $image['is_primary'],
                    'source' => $image['source'],
                    'removed' => false,
                    'status' => null,
                    'uploaded_by_user_id' => $image['created_by_user_id'] ?? null,
                ], $snapshot['images']),
            ];
            unset($proposal['gallery_publication']);
            $scenePlanEntry = collect($plan['entries'])->first(fn (array $entry): bool => ($entry['source'] ?? null) === 'marketing_scene');
            if (is_array($proposal['marketing_scene'] ?? null)) {
                $scene = $proposal['marketing_scene'];
                $scenePath = $scene['path'] ?? null;
                if ($scenePlanEntry) {
                    $scene['status'] = 'approved';
                    $scene['published_at'] = now()->toISOString();
                    $scene['image_url'] = collect($snapshot['images'])->firstWhere('image_path', $scenePlanEntry['public_path'])['image_url'] ?? null;
                } else {
                    $scene['status'] = 'not_approved';
                    $scene['image_url'] = null;
                }
                unset($scene['path'], $scene['draft_image_id']);
                $proposal['marketing_scene'] = $scene;
            }
            if (is_string($scenePath ?? null)) {
                $privatePaths[] = $scenePath;
            }
            $this->cleanupService->queue(array_values(array_unique($privatePaths)));
            $locked->forceFill(['proposal' => $proposal])->save();
        });

        return ProductRequest::query()->with(['store', 'product', 'resolvedProduct'])->findOrFail($requestId);
    }

    /** @param array<string,mixed> $proposal @return array<string,mixed> */
    public function serializeProposal(ProductRequest $request, array $proposal): array
    {
        if (is_array($proposal['gallery'] ?? null)) {
            $product = $request->resolvedProduct ?? $request->product;
            $imagesById = collect($product ? $this->galleryService->snapshot($product)['images'] : [])->keyBy('id');
            $proposal['gallery'] = array_merge($proposal['gallery'], [
                'entries' => array_map(function (array $entry) use ($request, $imagesById): array {
                    $image = isset($entry['product_image_id']) ? $imagesById->get((int) $entry['product_image_id']) : null;
                    $path = $entry['private_path'] ?? null;
                    $url = $image['image_url'] ?? null;
                    if (is_string($path)) {
                        $url = URL::temporarySignedRoute('scene.product-request-image.preview', now()->addMinutes(30), [
                            'productRequest' => $request->id,
                            'imageKey' => $entry['draft_image_id'],
                        ]);
                    }
                    $entry['image_url'] = $url;
                    unset($entry['private_path']);

                    return $entry;
                }, $proposal['gallery']['entries'] ?? []),
            ]);
            $first = collect($proposal['gallery']['entries'])->first(fn (array $entry): bool => ! ($entry['removed'] ?? false));
            if ($first) {
                $proposal['image'] = $first['image_url'] ?? null;
            }
            unset($proposal['gallery']['baseline']);
        }
        if (is_array($proposal['gallery_publication'] ?? null)) {
            $proposal['gallery_publication'] = [
                'status' => ($proposal['gallery_publication']['status'] ?? null) === 'pending'
                    ? 'approved_pending_publication'
                    : 'published',
                'approved_by_user_id' => $proposal['gallery_publication']['approved_by_user_id'] ?? null,
            ];
        }
        if (is_array($proposal['marketing_scene'] ?? null)) {
            $scene = $proposal['marketing_scene'];
            $path = $scene['path'] ?? null;
            $proposal['marketing_scene'] = [
                'theme_id' => $scene['theme_id'] ?? null,
                'status' => $scene['status'] ?? 'pending',
                'image_url' => $scene['image_url'] ?? null,
                'preview_url' => is_string($path)
                    ? URL::temporarySignedRoute('scene.marketing-request.preview', now()->addMinutes(30), ['productRequest' => $request->id])
                    : null,
            ];
        }

        return $proposal;
    }

    /** @param array<string,mixed> $proposal */
    public function discardDrafts(array $proposal, ?string $keepPath = null): array
    {
        $paths = [];
        foreach ($proposal['gallery']['entries'] ?? [] as $entry) {
            if (is_string($entry['private_path'] ?? null) && $entry['private_path'] !== $keepPath) {
                $paths[] = $entry['private_path'];
            }
        }
        $scenePath = $proposal['marketing_scene']['path'] ?? null;
        if (is_string($scenePath) && $scenePath !== $keepPath) {
            $paths[] = $scenePath;
        }
        $this->cleanupService->queue(array_values(array_unique($paths)));
        unset($proposal['gallery'], $proposal['gallery_publication']);

        return $proposal;
    }

    private function decodeManifest(mixed $manifest): array
    {
        if (is_string($manifest)) {
            try {
                $manifest = json_decode($manifest, true, 512, JSON_THROW_ON_ERROR);
            } catch (Throwable) {
                $manifest = null;
            }
        }
        if (! is_array($manifest) || ! is_array($manifest['entries'] ?? null) || ! is_int($manifest['revision'] ?? null)) {
            $this->invalid('gallery', 'The image gallery is invalid.');
        }

        return $manifest;
    }

    private function invalid(string $field, string $message): never
    {
        throw ValidationException::withMessages([$field => $message]);
    }
}
