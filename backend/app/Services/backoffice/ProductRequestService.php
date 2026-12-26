<?php

namespace App\Services\backoffice;

use App\Models\Category;
use App\Models\MarketingSceneDraft;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductRequest;
use App\Models\RestockRequest;
use App\Models\RestockRequestAllocation;
use App\Models\RestockRequestEvent;
use App\Models\StockTransferEvent;
use App\Models\Store;
use App\Models\User;
use App\Services\Auth\EnsurePortalGrant;
use App\Services\shared\NotificationService;
use App\Services\shared\ProductImageCleanupService;
use App\Services\shared\ProductImageGalleryService;
use App\Services\shared\SceneGenerationService;
use App\Support\ApiPresenter;
use App\Support\ProductImagePath;
use App\Support\RestockProgress;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class ProductRequestService
{
    /** Direct addition to a location that is not active; staff forms show their own bilingual text for `store_id`. */
    public const UNAVAILABLE_LOCATION_MESSAGE = 'هذا الموقع غير متاح لإضافة المخزون. اختر موقعاً متاحاً.';

    /** @var EloquentCollection<int, Category>|null Categories by id, loaded once for request lists. */
    private ?EloquentCollection $categoryLookup = null;

    public function __construct(
        private readonly SceneGenerationService $sceneGenerationService,
        private readonly ProductImageGalleryService $galleryService,
        private readonly ProductRequestGalleryService $requestGalleryService,
        private readonly ProductImageCleanupService $cleanupService,
        private readonly NotificationService $notificationService,
    ) {}

    /** @return array<int, array{id:int,name:string,kind:string}> */
    public function directAddLocations(): array
    {
        return Store::query()
            ->where(function ($query): void {
                $query->where('kind', 'physical')->orWhere('system_key', 'central-warehouse');
            })
            ->active()
            ->orderBy('id')
            ->get(['id', 'name', 'kind'])
            ->map(fn (Store $store): array => [
                'id' => $store->id,
                'name' => $store->name,
                'kind' => $store->kind,
            ])
            ->all();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function submit(User $requester, Store $store, array $data, mixed $galleryManifest = null, array $images = []): array
    {
        $proposal = array_intersect_key($data, array_flip(['name', 'details', 'price', 'qr_enabled']));
        // A suggestion only (#326): the product's category changes when a reviewer approves.
        if (array_key_exists('category_id', $data)) {
            $proposal['category_id'] = $this->categoryIdValue($data['category_id']);
        }
        $storedPaths = [];

        try {
            $request = DB::transaction(function () use ($requester, $store, $data, $galleryManifest, $images, $proposal, &$storedPaths): ProductRequest {
                $product = isset($data['product_id'])
                    ? $this->galleryService->lockForGalleryChange(Product::query()->findOrFail((int) $data['product_id']))
                    : null;
                $request = ProductRequest::query()->create([
                    'type' => $data['type'],
                    'status' => 'pending',
                    'requester_id' => $requester->id,
                    'requester_name' => $this->userName($requester),
                    'store_id' => $store->id,
                    'product_id' => $data['product_id'] ?? null,
                    'quantity' => (int) ($data['quantity'] ?? 0),
                    'proposal' => $proposal,
                ]);

                $scenePath = null;
                if (isset($data['scene_draft_id'])) {
                    $proposal['marketing_scene'] = $this->claimSceneDraft($requester, (string) $data['scene_draft_id'], $product);
                    $scenePath = $proposal['marketing_scene']['path'];
                    $request->proposal = $proposal;
                }

                if ($galleryManifest === null && $images !== []) {
                    $snapshot = $product
                        ? $this->galleryService->snapshot($product)
                        : ['fingerprint' => hash('sha256', '[]'), 'images' => []];
                    $entries = array_map(fn (array $image): array => [
                        'product_image_id' => (int) $image['id'],
                        'is_primary' => false,
                        'removed' => false,
                    ], $snapshot['images']);
                    array_unshift($entries, ['new_image_index' => 0, 'is_primary' => true, 'removed' => false]);
                    foreach (array_slice($images, 1, 4, true) as $fileIndex => $_file) {
                        $entries[] = ['new_image_index' => $fileIndex, 'is_primary' => false, 'removed' => false];
                    }
                    $galleryManifest = ['base_fingerprint' => $snapshot['fingerprint'], 'revision' => 0, 'entries' => $entries];
                }

                if ($galleryManifest !== null) {
                    $gallery = $this->requestGalleryService->storeProposalGallery($request, $product, $requester, $galleryManifest, $images, storedPaths: $storedPaths);
                    $proposal['gallery'] = $gallery;
                    foreach ($gallery['entries'] as $entry) {
                        // A rollback restores the claimed scene draft, so its file must survive.
                        if (is_string($entry['private_path'] ?? null) && $entry['private_path'] !== $scenePath) {
                            $storedPaths[] = $entry['private_path'];
                        }
                    }
                } elseif ($images !== []) {
                    throw ValidationException::withMessages(['gallery' => 'Choose how the uploaded images appear in the gallery.']);
                }

                if ($data['type'] === 'addition' && ! isset($data['product_id'])
                    && ! is_array($proposal['gallery'] ?? null)) {
                    throw ValidationException::withMessages(['gallery' => 'Add at least one product image.']);
                }

                $request->forceFill(['proposal' => $proposal])->save();

                return $request->fresh(['store', 'product', 'resolvedProduct']);
            });
        } catch (Throwable $exception) {
            $this->cleanupService->queue($storedPaths);
            throw $exception;
        }

        $this->notificationService->notifyNewProductRequest($request);

        return $this->map($request);
    }

    /**
     * Moves an add-window scene draft (ADR 0011) into a product request: the request now owns the
     * private image as its pending `marketing_scene`, and the draft can no longer be published or
     * reused. Only the requester's own pending draft for no card, or for the requested card, qualifies.
     *
     * @return array<string, mixed>
     */
    private function claimSceneDraft(User $requester, string $draftId, ?Product $product): array
    {
        $draft = MarketingSceneDraft::query()->whereKey($draftId)->lockForUpdate()->first();
        $usable = $draft
            && (int) $draft->user_id === (int) $requester->id
            && $draft->status === 'pending'
            && ($draft->product_id === null || (int) $draft->product_id === (int) $product?->id)
            && is_string($draft->image_path)
            && Storage::disk('local')->exists($draft->image_path);
        if (! $usable) {
            throw ValidationException::withMessages(['scene_draft_id' => 'Generate the marketing scene again before submitting.']);
        }

        $path = $draft->image_path;
        $draft->forceFill(['status' => 'attached', 'image_path' => null])->save();

        return [
            'path' => $path,
            'draft_image_id' => $draft->id,
            'theme_id' => $draft->theme_id,
            'status' => 'pending',
            'generated_by_user_id' => $requester->id,
        ];
    }

    /** @param array<int, array{product_id:int,quantity?:int|null}> $items */
    public function submitRestock(User $requester, Store $store, array $items): array
    {
        $restockRequest = DB::transaction(function () use ($requester, $store, $items): RestockRequest {
            $restockRequest = RestockRequest::query()->create([
                'requester_id' => $requester->id,
                'requester_name' => $this->userName($requester),
                'store_id' => $store->id,
            ]);

            foreach ($items as $item) {
                ProductRequest::query()->create([
                    'type' => 'restock',
                    'restock_request_id' => $restockRequest->id,
                    'status' => 'pending',
                    'requester_id' => $requester->id,
                    'requester_name' => $this->userName($requester),
                    'store_id' => $store->id,
                    'product_id' => $item['product_id'],
                    'quantity' => $item['quantity'] ?? null,
                ]);
            }

            return $restockRequest;
        });

        $restockRequest = $restockRequest->fresh(['store', 'lines.store', 'lines.product']);
        // The online manager's own request has no branch behind it.
        if ($store->kind === 'physical') {
            $this->notificationService->notifyNewProductRequest($restockRequest);
        }

        return $this->mapRestock($restockRequest);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<int, array<string, mixed>>
     */
    public function requests(array $filters = [], ?Store $store = null, bool $includeRestock = true, ?User $requester = null): array
    {
        $requests = ProductRequest::query()
            ->with(['store', 'product', 'resolvedProduct'])
            ->whereNull('restock_request_id')
            ->when($store, fn ($query) => $query->where('store_id', $store->id))
            ->when($requester, fn ($query) => $query->where('requester_id', $requester->id))
            ->when($filters['status'] ?? null, fn ($query, string $status) => $query->where('status', $status))
            ->when($filters['type'] ?? null, fn ($query, string $type) => $query->where('type', $type))
            ->latest('id')
            ->get()
            ->map(fn (ProductRequest $request): array => $this->map($request))
            ->values()
            ->toBase();

        if ($includeRestock && (! isset($filters['type']) || $filters['type'] === 'restock')) {
            $restocks = RestockRequest::query()
                ->with(['store', 'lines.store', 'lines.product', 'lines.resolvedProduct', 'lines.reviewer'])
                ->when($store, fn ($query) => $query->where('store_id', $store->id))
                ->when($requester, fn ($query) => $query->where('requester_id', $requester->id))
                ->latest('id')
                ->get()
                ->map(fn (RestockRequest $request): array => $this->mapRestock($request))
                ->filter(fn (array $request): bool => ! isset($filters['status'])
                    || $filters['status'] === $request['status']
                    || collect($request['lines'])->contains(fn (array $line): bool => $line['status'] === $filters['status']));

            $requests = $requests->concat($restocks->toBase());
        }

        return $requests->sortByDesc('created_at')->values()->all();
    }

    /**
     * ADR 0006: stock snapshots of the central warehouse are for the Stores Manager only.
     *
     * @param  array<int, array<string, mixed>>  $requests
     * @return array<int, array<string, mixed>>
     */
    public function withoutWarehouseStock(array $requests): array
    {
        $warehouseId = Store::query()->where('system_key', 'central-warehouse')->value('id');

        return array_map(fn (array $request): array => ($request['store']['id'] ?? null) === $warehouseId
            ? ['impact' => null, 'preview_quantity' => null] + $request
            : $request, $requests);
    }

    /** @return array<string, mixed> */
    public function generateRequestScene(User $actor, int $requestId, string $themeId, ?Store $store = null): array
    {
        $request = ProductRequest::query()->with(['store', 'product', 'resolvedProduct'])->findOrFail($requestId);
        abort_unless($request->status === 'pending', 409, 'Only a pending product request can receive a marketing scene.');
        abort_if($store && (int) $request->store_id !== $store->id, 404, 'Product request not found.');

        $proposal = $request->proposal ?? [];
        // ADR 0011: the proposed primary is the default scene source; it need not be the first entry.
        $activeEntries = collect($proposal['gallery']['entries'] ?? [])->reject(fn (array $entry): bool => (bool) ($entry['removed'] ?? false));
        $sourceEntry = $activeEntries->first(fn (array $entry): bool => (bool) ($entry['is_primary'] ?? false)) ?? $activeEntries->first();
        $sourcePath = $sourceEntry['private_path'] ?? null;
        $sourceDisk = 'local';
        if (! is_string($sourcePath) && isset($sourceEntry['product_image_id'])) {
            $sourcePath = ProductImage::query()->whereKey((int) $sourceEntry['product_image_id'])->value('image_path');
            $sourcePath = is_string($sourcePath) ? ProductImagePath::resolveStoragePath($sourcePath) : null;
            $sourceDisk = 'public';
        }
        if (! is_string($sourcePath)) {
            $sourcePath = $proposal['image'] ?? null;
            $sourceDisk = 'public';
        }
        if (! is_string($sourcePath)) {
            $currentProductImage = ($request->product ?? $request->resolvedProduct)?->image;
            $sourcePath = is_string($currentProductImage) ? ProductImagePath::resolveStoragePath($currentProductImage) : null;
            $sourceDisk = 'public';
        }
        if (! is_string($sourcePath) || ! Storage::disk($sourceDisk)->exists($sourcePath)) {
            throw ValidationException::withMessages([
                'image' => 'Add a product image to the request before generating a marketing scene.',
            ]);
        }

        $sourceBytes = Storage::disk($sourceDisk)->get($sourcePath);
        $sourceMime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($sourceBytes);
        $scenePath = $this->sceneGenerationService->createMarketingDraftImage($actor, $sourceBytes, $sourceMime, $themeId);
        if ($scenePath === null) {
            throw new HttpException(503, SceneGenerationService::UNAVAILABLE_MESSAGE);
        }

        try {
            return DB::transaction(function () use ($actor, $requestId, $themeId, $scenePath, $store): array {
                $locked = ProductRequest::query()
                    ->whereKey($requestId)
                    ->where('status', 'pending')
                    ->lockForUpdate()
                    ->first();
                abort_unless($locked && (! $store || (int) $locked->store_id === $store->id), 409, 'The product request is no longer available for a scene.');

                $proposal = $locked->proposal ?? [];
                $previousPath = $proposal['marketing_scene']['path'] ?? null;
                $previousDraftId = $proposal['marketing_scene']['draft_image_id'] ?? null;
                $proposal['marketing_scene'] = [
                    'path' => $scenePath,
                    'draft_image_id' => (string) Str::uuid(),
                    'theme_id' => $themeId,
                    'status' => 'pending',
                    'generated_by_user_id' => $actor->id,
                ];
                if (is_array($proposal['gallery'] ?? null) && is_string($previousDraftId)) {
                    $removedPrimary = false;
                    $proposal['gallery']['entries'] = array_values(array_filter(
                        $proposal['gallery']['entries'] ?? [],
                        function (array $entry) use ($previousDraftId, &$removedPrimary): bool {
                            if (($entry['draft_image_id'] ?? null) !== $previousDraftId) {
                                return true;
                            }
                            $removedPrimary = (bool) ($entry['is_primary'] ?? false);

                            return false;
                        },
                    ));
                    if ($removedPrimary) {
                        foreach ($proposal['gallery']['entries'] as &$entry) {
                            $entry['is_primary'] = ! ($entry['removed'] ?? false);
                            if ($entry['is_primary']) {
                                break;
                            }
                        }
                        unset($entry);
                    }
                    $proposal['gallery']['changed'] = true;
                    $proposal['gallery']['revision'] = (int) ($proposal['gallery']['revision'] ?? 0) + 1;
                }
                $locked->forceFill(['proposal' => $proposal])->save();

                if (is_string($previousPath) && $previousPath !== $scenePath) {
                    $this->cleanupService->queue([$previousPath]);
                }

                return $this->map($locked->fresh(['store', 'product', 'resolvedProduct']));
            });
        } catch (Throwable $exception) {
            $this->cleanupService->queue([$scenePath]);
            throw $exception;
        }
    }

    /** @return array<string,mixed> */
    public function addMarketingSceneToGallery(User $actor, int $requestId, ?Store $store = null): array
    {
        return DB::transaction(function () use ($actor, $requestId, $store): array {
            $request = ProductRequest::query()->whereKey($requestId)->where('status', 'pending')->lockForUpdate()->first();
            abort_unless($request && (! $store || (int) $request->store_id === $store->id), 404, 'Product request not found.');
            $proposal = $request->proposal ?? [];
            $proposal = $this->requestGalleryService->addMarketingScene($request, $actor, $proposal);
            $request->forceFill(['proposal' => $proposal])->save();

            return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
        });
    }

    /**
     * A pending request is claimed before any related card or balance is read.
     * This makes a second reviewer return the committed decision without applying
     * the location quantity a second time.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function review(User $reviewer, int $requestId, array $data, mixed $galleryManifest = null, array $galleryFiles = []): array
    {
        $decision = (string) $data['decision'];
        $storedPaths = [];

        abort_if(ProductRequest::query()->whereKey($requestId)->where('type', 'restock')->exists(), 409, 'Restock requests are read-only in this review flow.');

        try {
            $result = DB::transaction(function () use ($reviewer, $requestId, $data, $galleryManifest, $galleryFiles, $decision, &$storedPaths): array {
                app(EnsurePortalGrant::class)->insideTransaction(request());
                $claimed = ProductRequest::query()
                    ->whereKey($requestId)
                    ->where('status', 'pending')
                    ->update(['status' => 'processing']);

                if ($claimed === 0) {
                    $existing = ProductRequest::query()->with(['store', 'product', 'resolvedProduct'])->findOrFail($requestId);

                    return $this->map($existing);
                }

                $request = ProductRequest::query()->with(['store', 'product', 'resolvedProduct'])->findOrFail($requestId);
                $proposal = $request->proposal ?? [];

                if ($decision === 'reject') {
                    $proposal = $this->resolveRejectedScene($proposal);
                    $proposal = $this->requestGalleryService->discardDrafts($proposal);
                    $request->forceFill([
                        'status' => 'rejected',
                        'decision' => 'reject',
                        'reviewer_id' => $reviewer->id,
                        'reviewer_name' => $this->userName($reviewer),
                        'reviewed_at' => now(),
                        'rejection_reason' => $data['rejection_reason'],
                        'proposal' => $proposal,
                    ])->save();

                    return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
                }

                if ($decision === 'link' || $request->type !== 'addition' || $request->product_id !== null) {
                    if (isset($data['name_en'])) {
                        throw ValidationException::withMessages(['name_en' => 'Only a new product can receive an English name during review.']);
                    }
                    if (isset($data['details_en'])) {
                        throw ValidationException::withMessages(['details_en' => 'Only a new product can receive an English description during review.']);
                    }
                    if (isset($data['max_quantity_per_order'])) {
                        throw ValidationException::withMessages(['max_quantity_per_order' => 'Only a new product can receive an order limit during review.']);
                    }
                }

                if ($decision === 'link') {
                    if ($request->type !== 'addition') {
                        throw ValidationException::withMessages(['decision' => 'Only an intake request can be linked to an existing product.']);
                    }
                    if ($galleryManifest !== null || $galleryFiles !== []) {
                        throw ValidationException::withMessages(['gallery' => 'A linked product keeps its current gallery.']);
                    }

                    $product = $this->galleryService->lockForGalleryChange(Product::query()->findOrFail((int) $data['linked_product_id']));
                    $scene = $proposal['marketing_scene'] ?? null;
                    $approveScene = (bool) ($data['approve_scene'] ?? false);
                    if ($approveScene && (! is_array($scene) || ! is_string($scene['path'] ?? null))) {
                        throw ValidationException::withMessages(['approve_scene' => 'Generate a marketing scene before approving it.']);
                    }
                    $publication = $approveScene
                        ? $this->requestGalleryService->preparePublication($request, $product, $reviewer, null, [], appendScene: true)
                        : null;
                    if (! $approveScene && is_array($proposal['marketing_scene'] ?? null)) {
                        $proposal['marketing_scene'] = $this->resolveRequestScene($request, false);
                    }
                    $proposal = $this->requestGalleryService->discardDrafts(
                        $proposal,
                        $publication ? ($scene['path'] ?? null) : null,
                    );
                    if ($publication) {
                        $proposal['gallery_publication'] = $publication;
                    }

                    $before = $this->balanceQuantity($product->id, $request->store_id);
                    $this->addBalance($product->id, $request->store_id, (int) $request->quantity);
                    $after = $this->balanceQuantity($product->id, $request->store_id);

                    $request->forceFill([
                        'status' => 'linked',
                        'decision' => 'link',
                        'reviewer_id' => $reviewer->id,
                        'reviewer_name' => $this->userName($reviewer),
                        'reviewed_at' => now(),
                        'resolved_product_id' => $product->id,
                        'proposal' => $proposal,
                        'impact_before' => $this->impact($request->store, $before),
                        'impact_after' => $this->impact($request->store, $after),
                    ])->save();

                    return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
                }

                $proposal = $this->withoutDeletedCategory($this->finalProposal($proposal, $data), $request->type);
                // The #130 review dialog approves a pending scene with `approve_scene`;
                // the scene joins the proposed gallery as a non-primary entry before publication.
                if ((bool) ($data['approve_scene'] ?? false) && $galleryManifest === null
                    && ($proposal['marketing_scene']['status'] ?? null) === 'pending') {
                    $proposal = $this->requestGalleryService->addMarketingScene($request, $reviewer, $proposal);
                    $request->forceFill(['proposal' => $proposal])->save();
                }
                $product = $request->product;
                $pendingInitialGalleryRequestId = null;

                if ($request->type === 'modification') {
                    if (! $product) {
                        throw new HttpException(404, 'The requested product no longer exists.');
                    }

                    $this->applyProposal($product, $proposal, $reviewer);
                } elseif (! $product) {
                    $willPublishGallery = $galleryManifest !== null
                        || $galleryFiles !== []
                        || (bool) ($proposal['gallery']['changed'] ?? false);
                    $pendingInitialGalleryRequestId = $request->type === 'addition' && $willPublishGallery
                        ? $request->id
                        : null;
                    $product = $this->createProduct([
                        ...$proposal,
                        'name_en' => $data['name_en'] ?? null,
                        'details_en' => $data['details_en'] ?? null,
                        'max_quantity_per_order' => $data['max_quantity_per_order'] ?? null,
                    ], $reviewer, $pendingInitialGalleryRequestId);
                } elseif ($decision === 'edit') {
                    $this->applyProposal($product, $proposal, $reviewer);
                }

                $reviewManifest = $galleryManifest;
                if ($reviewManifest === null && $galleryFiles !== []) {
                    $product = $this->galleryService->lockForGalleryChange($product);
                    $gallery = $proposal['gallery'] ?? null;
                    if (is_array($gallery)) {
                        $entries = array_map(function (array $entry): array {
                            if (! ($entry['removed'] ?? false) && ($entry['is_primary'] ?? false)) {
                                $entry['removed'] = true;
                                $entry['status'] = 'deleted';
                                $entry['is_primary'] = false;
                            }

                            return [
                                'product_image_id' => $entry['product_image_id'] ?? null,
                                'draft_image_id' => $entry['draft_image_id'] ?? null,
                                'removed' => $entry['removed'] ?? false,
                                'is_primary' => $entry['is_primary'] ?? false,
                            ];
                        }, $gallery['entries'] ?? []);
                        $entries = array_values(array_filter($entries, fn (array $entry): bool => $entry['product_image_id'] !== null || $entry['draft_image_id'] !== null));
                        foreach ($galleryFiles as $index => $_file) {
                            $entries[] = ['new_image_index' => $index, 'removed' => false, 'is_primary' => $index === 0];
                        }
                        $reviewManifest = [
                            'base_fingerprint' => $gallery['base_fingerprint'],
                            'revision' => (int) ($gallery['revision'] ?? 0),
                            'entries' => $entries,
                        ];
                    } else {
                        $snapshot = $this->galleryService->snapshot($product);
                        $entries = array_map(fn (array $image): array => [
                            'product_image_id' => (int) $image['id'],
                            'removed' => false,
                            'is_primary' => false,
                        ], $snapshot['images']);
                        if ($entries !== []) {
                            foreach ($entries as &$entry) {
                                $entry['removed'] = true;
                            }
                            unset($entry);
                        }
                        foreach ($galleryFiles as $index => $_file) {
                            $entries[] = ['new_image_index' => $index, 'removed' => false, 'is_primary' => $index === 0];
                        }
                        $reviewManifest = ['base_fingerprint' => $snapshot['fingerprint'], 'revision' => 0, 'entries' => $entries];
                    }
                }

                $publication = $this->requestGalleryService->preparePublication(
                    $request,
                    $product,
                    $reviewer,
                    $reviewManifest,
                    $galleryFiles,
                    storedPaths: $storedPaths,
                );
                if ($pendingInitialGalleryRequestId !== null && $publication === null) {
                    throw new HttpException(409, 'The new product gallery could not be prepared for publication.');
                }
                if ($reviewManifest !== null) {
                    $reviewedGallery = $request->fresh()->proposal['gallery'] ?? null;
                    if (is_array($reviewedGallery)) {
                        $proposal['gallery'] = $reviewedGallery;
                    }
                }
                if ($publication) {
                    $proposal['gallery_publication'] = $publication;
                } else {
                    if (is_array($proposal['marketing_scene'] ?? null)) {
                        $proposal['marketing_scene'] = $this->resolveRequestScene($request, false);
                    }
                    $proposal = $this->requestGalleryService->discardDrafts($proposal);
                }

                $before = $request->type === 'addition'
                    ? $this->balanceQuantity($product->id, $request->store_id)
                    : null;

                if ($request->type === 'addition') {
                    $this->addBalance($product->id, $request->store_id, (int) $request->quantity);
                }

                $after = $request->type === 'addition'
                    ? $this->balanceQuantity($product->id, $request->store_id)
                    : null;

                $request->forceFill([
                    'status' => 'approved',
                    'decision' => $decision,
                    'reviewer_id' => $reviewer->id,
                    'reviewer_name' => $this->userName($reviewer),
                    'reviewed_at' => now(),
                    'resolved_product_id' => $product->id,
                    'proposal' => $proposal,
                    'impact_before' => $before === null ? null : $this->impact($request->store, $before),
                    'impact_after' => $after === null ? null : $this->impact($request->store, $after),
                ])->save();

                return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
            });
        } catch (Throwable $exception) {
            $this->cleanupService->queue($storedPaths);
            throw $exception;
        }

        if (in_array($result['status'] ?? null, ['approved', 'linked'], true)) {
            $existing = ProductRequest::query()->findOrFail($requestId);
            if ($existing->decision === $decision
                && ($existing->proposal['gallery_publication']['status'] ?? null) === 'pending') {
                return $this->map($this->requestGalleryService->publish($requestId, $reviewer));
            }
        }

        return $result;
    }

    /**
     * Validation for the new-card images of a direct addition. `images[]` is the
     * ordered gallery (1-5 files); the old single-file `image` field is refused (#230).
     *
     * @return array<string, array<int, string>>
     */
    public static function directAddImageRules(): array
    {
        return [
            'image' => ['prohibited'],
            'images' => ['required_without:product_id', 'array', 'min:1', 'max:'.ProductImageGalleryService::MAX_IMAGES, 'prohibits:product_id'],
            'images.*' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120'],
            'primary_index' => ['sometimes', 'integer', 'min:0'],
            // An add-window marketing scene (product-less draft) placed at `scene_index` of the gallery.
            'scene_draft_id' => ['nullable', 'uuid', 'prohibits:product_id', 'required_with:scene_index'],
            'scene_index' => ['sometimes', 'integer', 'min:0'],
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<int, UploadedFile>  $images  ordered gallery for a new card
     * @return array<string, mixed>
     */
    public function directAdd(User $actor, Store $store, array $data, array $images = []): array
    {
        if ($actor->type === 'online-manager') {
            $onlineStoreId = Store::query()->where('system_key', 'online-store')->value('id');

            abort_unless($onlineStoreId && (int) $onlineStoreId === $store->id, 403, 'Online managers can add stock only to the Online store.');
        } elseif ($actor->type === 'admin') {
            abort_unless($store->kind === 'physical' || $store->system_key === 'central-warehouse', 422, 'Choose a physical store or warehouse.');
        } else {
            abort(403);
        }

        $images = array_values($images);
        // Gallery positions cover the uploads plus an optional scene; `primary_index` and
        // `scene_index` both count over that combined order.
        $sceneDraftId = isset($data['scene_draft_id']) ? (string) $data['scene_draft_id'] : null;
        $galleryCount = count($images) + ($sceneDraftId === null ? 0 : 1);
        if ($galleryCount > ProductImageGalleryService::MAX_IMAGES) {
            throw ValidationException::withMessages(['images' => 'A product gallery holds at most five images, including the marketing scene.']);
        }
        $sceneIndex = $sceneDraftId === null ? null : min((int) ($data['scene_index'] ?? count($images)), count($images));
        // Without a chosen primary the first upload is primary; a scene is primary only when named.
        $primaryIndex = isset($data['primary_index']) ? (int) $data['primary_index'] : ($sceneIndex === 0 ? 1 : 0);
        if (! isset($data['product_id']) && $primaryIndex >= $galleryCount) {
            throw ValidationException::withMessages(['primary_index' => 'Choose one of the uploaded images as the primary image.']);
        }
        $sceneIsPrimary = $sceneIndex !== null && $primaryIndex === $sceneIndex;
        // Until the scene is published the card keeps an uploaded primary.
        $uploadPrimaryIndex = $sceneIsPrimary ? 0 : ($sceneIndex !== null && $primaryIndex > $sceneIndex ? $primaryIndex - 1 : $primaryIndex);
        $storedPaths = [];
        $scene = null;

        try {
            $result = DB::transaction(function () use ($actor, $store, $data, $images, $uploadPrimaryIndex, $sceneDraftId, $sceneIndex, &$scene, &$storedPaths): array {
                // Before any write, re-read the location: only the stores directAddLocations() offers take
                // stock, including when a branch was disabled after the window opened. SQLite ignores row
                // locks, so take its write lock first with a no-op update, as LocksReturnStore does (ADR 0019);
                // a deferred transaction that reads first fails at once instead of waiting for another writer.
                // This helps only a caller that owns the outermost transaction (a direct service call). Over
                // HTTP the staff session middleware's transaction has already read the session, so the request
                // still fails behind another writer, as before this check.
                if (DB::connection()->getDriverName() === 'sqlite') {
                    DB::table('stores')->where('id', $store->id)->update(['id' => DB::raw('id')]);
                }
                // A shared lock is enough: it only has to hold off a status change until this add commits.
                // FOR UPDATE would also block other writers' foreign-key checks on this store and add
                // deadlocks with transfers, damage classification and checkout on PostgreSQL.
                if (! Store::query()->whereKey($store->id)->sharedLock()->first()?->isActive()) {
                    throw ValidationException::withMessages(['store_id' => self::UNAVAILABLE_LOCATION_MESSAGE]);
                }
                $proposal = [];
                if (isset($data['product_id'])) {
                    $product = Product::query()->findOrFail((int) $data['product_id']);
                } else {
                    $proposal = $this->finalProposal(array_diff_key($data, array_flip(['images', 'primary_index'])), []);
                    $product = $this->createProduct($proposal, $actor);
                    if ($sceneDraftId !== null) {
                        $scene = $this->approveDirectSceneDraft($actor, $sceneDraftId, $product, (int) $sceneIndex);
                    }
                    $gallery = $this->galleryService->upload($product, $images, $actor);
                    $storedPaths = array_column($gallery, 'image_path');
                    $primaryId = (int) $gallery[$uploadPrimaryIndex]['id'];
                    $this->galleryService->setPrimary($product, $primaryId);
                    $proposal['image'] = $gallery[$uploadPrimaryIndex]['image_path'];
                    $product = $product->fresh();
                }
                $before = $this->balanceQuantity($product->id, $store->id);
                $this->addBalance($product->id, $store->id, (int) $data['quantity']);
                $after = $this->balanceQuantity($product->id, $store->id);

                $request = ProductRequest::query()->create([
                    'type' => 'addition',
                    'status' => 'approved',
                    'requester_id' => $actor->id,
                    'requester_name' => $this->userName($actor),
                    'reviewer_id' => $actor->id,
                    'reviewer_name' => $this->userName($actor),
                    'reviewed_at' => now(),
                    'store_id' => $store->id,
                    'product_id' => $product->id,
                    'resolved_product_id' => $product->id,
                    'quantity' => (int) $data['quantity'],
                    'proposal' => $proposal,
                    'decision' => 'direct_add',
                    'impact_before' => $this->impact($store, $before),
                    'impact_after' => $this->impact($store, $after),
                ]);

                return ['request_id' => $request->id];
            });
        } catch (Throwable $exception) {
            if ($storedPaths !== []) {
                Storage::disk('public')->delete($storedPaths);
            }

            throw $exception;
        }

        $request = ProductRequest::query()->findOrFail($result['request_id']);
        $scenePending = false;
        if ($scene !== null) {
            $scenePath = $this->publishDirectScene($actor, $scene, (int) $request->product_id, (int) $sceneIndex, $sceneIsPrimary);
            $scenePending = $scenePath === null;
            if ($sceneIsPrimary && $scenePath !== null) {
                $request->forceFill(['proposal' => ['image' => $scenePath] + ($request->proposal ?? [])])->save();
            }
        }

        return $this->map($request->fresh(['store', 'product', 'resolvedProduct']))
            + ($scenePending ? ['scene_publication_pending' => true] : []);
    }

    /**
     * A direct addition is the central approval of its add-window scene (ADR 0011): the draft is
     * bound to the new card and approved inside the card's transaction, then published after commit.
     * It keeps its arranged gallery position, so a retried publication returns it there.
     */
    private function approveDirectSceneDraft(User $actor, string $draftId, Product $product, int $sceneIndex): MarketingSceneDraft
    {
        $draft = MarketingSceneDraft::query()->whereKey($draftId)->lockForUpdate()->first();
        $usable = $draft
            && (int) $draft->user_id === (int) $actor->id
            && $draft->status === 'pending'
            && $draft->product_id === null
            && is_string($draft->image_path)
            && Storage::disk('local')->exists($draft->image_path);
        if (! $usable) {
            throw ValidationException::withMessages(['scene_draft_id' => 'Generate the marketing scene again before adding the product.']);
        }
        $draft->forceFill(['product_id' => $product->id, 'status' => 'approved', 'approved_at' => now(), 'gallery_index' => $sceneIndex])->save();

        return $draft;
    }

    /**
     * Copies the approved scene to the card's gallery, then moves it to its arranged place and,
     * when chosen, makes it the primary. A storage failure keeps the card and the approved draft;
     * `POST /api/staff/scene/marketing/{draft}/save` retries the publication at the draft's
     * `gallery_index` (clamped to the gallery as it is then).
     */
    private function publishDirectScene(User $actor, MarketingSceneDraft $scene, int $productId, int $sceneIndex, bool $primary): ?string
    {
        $path = (string) $scene->image_path;
        try {
            $image = $this->sceneGenerationService->publishMarketingDraftImage($path, $productId, $actor, marketingDraftId: $scene->id);
        } catch (Throwable $exception) {
            Log::warning('ProductRequestService::publishDirectScene could not publish an approved scene.', [
                'marketing_scene_draft_id' => $scene->id,
                'product_id' => $productId,
                'exception' => $exception::class,
            ]);

            return null;
        }

        $scene->forceFill(['published_at' => now(), 'image_path' => null])->save();
        $this->sceneGenerationService->deleteMarketingDraftImage($path);

        $product = Product::query()->findOrFail($productId);
        $this->galleryService->moveImage($product, (int) $image->id, $sceneIndex);
        if ($primary) {
            $this->galleryService->setPrimary($product, (int) $image->id);
        }

        return $image->image_path;
    }

    /** @param array<string, mixed> $base @param array<string, mixed> $overrides @return array<string, mixed> */
    private function finalProposal(array $base, array $overrides): array
    {
        $final = array_replace($base, array_intersect_key($overrides, array_flip(['name', 'details', 'price'])));
        // The reviewer's category replaces the suggestion; an explicit null is «غير مصنف» (#326).
        if (array_key_exists('category_id', $overrides)) {
            $final['category_id'] = $this->categoryIdValue($overrides['category_id']);
        }

        return $final;
    }

    /** @param array<string, mixed> $proposal */
    private function createProduct(array $proposal, User $actor, ?int $pendingInitialGalleryRequestId = null): Product
    {
        $price = (float) ($proposal['price'] ?? 0);
        $image = $proposal['image'] ?? null;

        if ($image && ! Storage::disk('public')->exists($image)) {
            throw new HttpException(422, 'The submitted product image is no longer available.');
        }

        $product = Product::query()->create([
            'category_id' => $this->categoryIdValue($proposal['category_id'] ?? null),
            'name' => (string) $proposal['name'],
            'name_en' => $proposal['name_en'] ?? null,
            'max_quantity_per_order' => $proposal['max_quantity_per_order'] ?? null,
            'details' => $proposal['details'] ?? null,
            'details_en' => $proposal['details_en'] ?? null,
            'old_price' => $price,
            'new_price' => $price,
            'amount' => 0,
            'image' => null,
            'status' => 'active',
            'pending_initial_gallery_request_id' => $pendingInitialGalleryRequestId,
            'average_rate' => 0,
            'qr_enabled' => (bool) ($proposal['qr_enabled'] ?? true),
        ]);

        if (is_string($image) && $image !== '') {
            $this->galleryService->setPrimaryByPath($product, $image, $actor);
        }

        return $product->fresh();
    }

    /** A category id as a request carries it; null is «غير مصنف» (#326). */
    private function categoryIdValue(mixed $categoryId): ?int
    {
        return $categoryId === null ? null : (int) $categoryId;
    }

    /**
     * A suggested category deleted while the request waited (#326): a new product becomes
     * «غير مصنف», and an edit request no longer changes the product's category. A reviewer's
     * choice is validated to exist, so only a stale suggestion reaches the fallback.
     *
     * @param  array<string, mixed>  $proposal
     * @return array<string, mixed>
     */
    private function withoutDeletedCategory(array $proposal, string $type): array
    {
        $categoryId = $proposal['category_id'] ?? null;
        if ($categoryId === null || Category::query()->whereKey($categoryId)->exists()) {
            return $proposal;
        }
        if ($type === 'modification') {
            unset($proposal['category_id']);
        } else {
            $proposal['category_id'] = null;
        }

        return $proposal;
    }

    /** @param array<string, mixed> $proposal */
    private function applyProposal(Product $product, array $proposal, User $actor): void
    {
        $changes = [];
        foreach (['name', 'details'] as $field) {
            if (array_key_exists($field, $proposal)) {
                $changes[$field] = $proposal[$field];
            }
        }
        if (array_key_exists('price', $proposal)) {
            $changes['new_price'] = (float) $proposal['price'];
        }
        // An edit request without the key leaves the category alone; null is «غير مصنف» (#326).
        if (array_key_exists('category_id', $proposal)) {
            $changes['category_id'] = $this->categoryIdValue($proposal['category_id']);
        }
        $imagePath = array_key_exists('image', $proposal) ? (string) $proposal['image'] : null;

        if ($changes !== []) {
            $product->forceFill($changes)->save();
        }

        if ($imagePath !== null && $imagePath !== '') {
            $this->galleryService->setPrimaryByPath($product, $imagePath, $actor);
        }
    }

    private function balanceQuantity(int $productId, int $storeId): int
    {
        return (int) (DB::table('store_stock_balances')
            ->where('product_id', $productId)
            ->where('store_id', $storeId)
            ->value('quantity') ?? 0);
    }

    private function addBalance(int $productId, int $storeId, int $quantity): void
    {
        $now = now();
        DB::table('store_stock_balances')->insertOrIgnore([
            'product_id' => $productId,
            'store_id' => $storeId,
            'quantity' => 0,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        DB::table('store_stock_balances')
            ->where('product_id', $productId)
            ->where('store_id', $storeId)
            ->increment('quantity', $quantity, ['updated_at' => $now]);
    }

    /** @return array{store_id:int,store_name:string,quantity:int} */
    private function impact(Store $store, int $quantity): array
    {
        return [
            'store_id' => $store->id,
            'store_name' => $store->name,
            'quantity' => $quantity,
        ];
    }

    private function userName(User $user): string
    {
        return trim($user->first_name.' '.$user->last_name);
    }

    private function publicImageUrl(string $path): string
    {
        return str_starts_with($path, '/storage/') ? $path : '/storage/'.ltrim($path, '/');
    }

    /** @return array{id:int,name:string,name_en:?string,is_active:bool}|null */
    private function categorySummary(mixed $categoryId): ?array
    {
        if ($categoryId === null) {
            return null;
        }
        $this->categoryLookup ??= Category::query()->get(['id', 'name', 'name_en', 'is_active'])->keyBy('id');
        $category = $this->categoryLookup->get((int) $categoryId);

        return $category ? [
            'id' => $category->id,
            'name' => $category->name,
            'name_en' => $category->name_en,
            'is_active' => (bool) $category->is_active,
        ] : null;
    }

    /** @return array<string, mixed> */
    private function map(ProductRequest $request): array
    {
        $request->loadMissing(['store', 'product', 'resolvedProduct']);
        $proposal = $request->proposal ?? [];
        if (! empty($proposal['image'])) {
            $proposal['image'] = $this->publicImageUrl((string) $proposal['image']);
        }
        $proposal = $this->requestGalleryService->serializeProposal($request, $proposal);

        return [
            'id' => $request->id,
            'number' => $request->request_number,
            'type' => $request->type,
            'status' => $request->status,
            'requester' => [
                'id' => $request->requester_id,
                'name' => $request->requester_name,
            ],
            'store' => [
                'id' => $request->store->id,
                'name' => $request->store->name,
                'kind' => $request->store->kind,
            ],
            'product' => $request->product ? [
                'id' => $request->product->id,
                'name' => $request->product->name,
                'image' => $request->product->image,
                'details' => $request->product->details,
                'price' => (float) ($request->product->new_price ?? $request->product->old_price ?? 0),
                'category' => $this->categorySummary($request->product->category_id),
            ] : null,
            'resolved_product' => $request->resolvedProduct ? [
                'id' => $request->resolvedProduct->id,
                'name' => $request->resolvedProduct->name,
                'image' => $request->resolvedProduct->image,
                'details' => $request->resolvedProduct->details,
                'price' => (float) ($request->resolvedProduct->new_price ?? $request->resolvedProduct->old_price ?? 0),
            ] : null,
            'quantity' => $request->quantity === null ? null : (int) $request->quantity,
            'proposal' => $proposal,
            // The suggested (or, once approved, final) category; null is «غير مصنف» or one deleted since.
            'proposed_category' => $this->categorySummary($proposal['category_id'] ?? null),
            'decision' => $request->decision,
            'reviewer' => $request->reviewer_id ? [
                'id' => $request->reviewer_id,
                'name' => $request->reviewer_name,
            ] : null,
            'rejection_reason' => $request->rejection_reason,
            'preview_quantity' => $request->status === 'pending' && $request->type === 'addition'
                ? ($request->product ? $this->balanceQuantity($request->product->id, $request->store_id) : 0)
                : null,
            'impact' => $request->impact_before !== null || $request->impact_after !== null ? [
                'before' => $request->impact_before,
                'after' => $request->impact_after,
            ] : null,
            'created_at' => $request->created_at,
            'updated_at' => $request->updated_at,
        ];
    }

    /** @return array<string, mixed> */
    private function mapRestock(RestockRequest $request): array
    {
        $request->loadMissing([
            'store',
            'lines.product',
            'lines.store',
            'lines.resolvedProduct',
            'lines.reviewer',
            'lines.restockAllocations.source',
            'lines.restockAllocations.transfer.events.actor',
            'lines.restockEvents.actor',
        ]);
        $lines = $request->lines->map(function (ProductRequest $line): array {
            $mapped = $this->map($line);
            $mapped['current_balance'] = $line->product ? $this->balanceQuantity($line->product->id, $line->store_id) : 0;
            $mapped['close_reason'] = $line->restock_close_reason;
            $mapped['closed_quantity'] = $line->restock_closed_quantity === null ? null : (int) $line->restock_closed_quantity;
            $mapped['allocations'] = $line->restockAllocations->map(function (RestockRequestAllocation $allocation): array {
                $transfer = $allocation->transfer;

                return [
                    'id' => (int) $allocation->id,
                    'quantity' => (int) $allocation->quantity,
                    'source' => ['id' => (int) $allocation->source_store_id, 'name' => $allocation->source->name],
                    'transfer' => [
                        'id' => (int) $transfer->id,
                        'reference' => $transfer->reference(),
                        'status' => $transfer->status,
                        'quantity' => (int) $transfer->quantity,
                        'received_quantity' => (int) $transfer->received_quantity,
                        'outstanding_quantity' => $transfer->outstandingQuantity(),
                        'events' => $transfer->events->map(fn (StockTransferEvent $event): array => [
                            'type' => $event->event_type,
                            'quantity' => $event->quantity,
                            'reason' => $event->reason,
                            'actor_name' => ApiPresenter::fullName($event->actor?->first_name, $event->actor?->last_name),
                            'at' => $event->created_at?->toIso8601String(),
                        ])->values()->all(),
                    ],
                ];
            })->values()->all();
            $mapped['events'] = $line->restockEvents->map(fn (RestockRequestEvent $event): array => [
                'action' => $event->action,
                'actor_name' => $event->actor_name,
                'reason' => $event->reason,
                'at' => $event->created_at?->toIso8601String(),
            ])->values()->all();
            $progress = RestockProgress::fromAllocations($line->restockAllocations);
            $mapped['transferred_quantity'] = $progress['transferred'];
            $mapped['received_quantity'] = $progress['received'];
            $mapped['outstanding_quantity'] = $progress['outstanding'];
            $mapped['remaining_quantity'] = $line->quantity === null
                ? null
                : max(0, (int) $line->quantity - $mapped['received_quantity'] - $mapped['outstanding_quantity'] - (int) ($mapped['closed_quantity'] ?? 0));

            return $mapped;
        })->values();
        $statuses = $lines->pluck('status')->unique();

        return [
            'id' => 'restock-'.$request->id,
            'number' => $request->request_number,
            'type' => 'restock',
            'status' => $statuses->count() === 1 ? $statuses->first() : 'mixed',
            'requester' => ['id' => $request->requester_id, 'name' => $request->requester_name],
            'store' => ['id' => $request->store->id, 'name' => $request->store->name, 'kind' => $request->store->kind],
            'lines' => $lines->all(),
            'created_at' => $request->created_at,
            'updated_at' => $request->updated_at,
        ];
    }

    /** @param array<string, mixed> $proposal @return array<string, mixed> */
    private function resolveRejectedScene(array $proposal): array
    {
        $scene = $proposal['marketing_scene'] ?? null;
        if (! is_array($scene)) {
            return $proposal;
        }

        $path = $scene['path'] ?? null;
        $proposal['marketing_scene'] = [
            'theme_id' => $scene['theme_id'] ?? null,
            'status' => 'rejected',
            'image_url' => null,
            'preview_url' => null,
        ];
        if (is_string($path)) {
            $this->cleanupService->queue([$path]);
        }

        return $proposal;
    }

    /** @param array<string, mixed> $scene @return array<string, mixed> */
    private function resolveRequestScene(ProductRequest $request, bool $approve): array
    {
        $path = $request->proposal['marketing_scene']['path'] ?? null;
        $scene = $request->proposal['marketing_scene'];

        if (! $approve || ! is_string($path)) {
            $this->cleanupService->queue(is_string($path) ? [$path] : []);

            return [
                'theme_id' => $scene['theme_id'] ?? null,
                'status' => 'not_approved',
                'image_url' => null,
                'preview_url' => null,
            ];
        }

        return [
            'theme_id' => $scene['theme_id'] ?? null,
            'status' => 'approved',
            'path' => $path,
            'published_at' => null,
            'image_url' => null,
        ];
    }
}
