<?php

namespace App\Services\backoffice;

use App\Models\Product;
use App\Models\ProductRequest;
use App\Models\RestockRequest;
use App\Models\RestockRequestAllocation;
use App\Models\RestockRequestEvent;
use App\Models\StockTransferEvent;
use App\Models\Store;
use App\Models\User;
use App\Services\Auth\EnsurePortalGrant;
use App\Services\shared\SceneGenerationService;
use App\Support\ApiPresenter;
use App\Support\RestockProgress;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class ProductRequestService
{
    public function __construct(private readonly SceneGenerationService $sceneGenerationService) {}

    /** @return array<int, array{id:int,name:string,kind:string}> */
    public function directAddLocations(): array
    {
        return Store::query()
            ->where(function ($query): void {
                $query->where('kind', 'physical')->orWhere('system_key', 'central-warehouse');
            })
            ->where('status', 'active')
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
    public function submit(User $requester, Store $store, array $data, ?UploadedFile $image = null): array
    {
        $proposal = array_intersect_key($data, array_flip(['name', 'details', 'price', 'qr_enabled']));

        if ($image) {
            $proposal['image'] = $image->store('product-requests', 'public');
        }

        $request = ProductRequest::query()->create([
            'type' => $data['type'],
            'status' => 'pending',
            'requester_id' => $requester->id,
            'requester_name' => $this->userName($requester),
            'store_id' => $store->id,
            'product_id' => $data['product_id'] ?? null,
            'quantity' => isset($data['quantity']) ? (int) $data['quantity'] : 0,
            'proposal' => $proposal,
        ]);

        return $this->map($request->refresh());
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

        return $this->mapRestock($restockRequest->fresh(['store', 'lines.store', 'lines.product']));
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

    /** @return array{before:int,after:int} */
    public function linkPreview(int $requestId, int $productId): array
    {
        $request = ProductRequest::query()->find($requestId);
        abort_unless($request, 404, 'Product request not found.');
        abort_unless($request->status === 'pending' && $request->type === 'addition', 409, 'Only a pending addition can be previewed.');
        abort_unless(Product::query()->whereKey($productId)->exists(), 404, 'Product not found.');
        $before = $this->balanceQuantity($productId, $request->store_id);

        return ['before' => $before, 'after' => $before + (int) $request->quantity];
    }

    /** @return array<string, mixed> */
    public function generateRequestScene(User $actor, int $requestId, string $themeId, ?Store $store = null): array
    {
        $request = ProductRequest::query()->with(['store', 'product', 'resolvedProduct'])->findOrFail($requestId);
        abort_unless($request->status === 'pending', 409, 'Only a pending product request can receive a marketing scene.');
        abort_if($store && (int) $request->store_id !== $store->id, 404, 'Product request not found.');

        $sourcePath = $request->proposal['image'] ?? null;
        if (! is_string($sourcePath) || ! Storage::disk('public')->exists($sourcePath)) {
            throw ValidationException::withMessages([
                'image' => 'Upload a product image with the request before generating a marketing scene.',
            ]);
        }

        $sourceBytes = Storage::disk('public')->get($sourcePath);
        $sourceMime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($sourceBytes);
        $scenePath = $this->sceneGenerationService->createMarketingDraftImage($actor, $sourceBytes, $sourceMime, $themeId);
        if ($scenePath === null) {
            throw new HttpException(503, 'The scene generation service is unavailable.');
        }

        try {
            return DB::transaction(function () use ($requestId, $themeId, $scenePath, $store): array {
                $locked = ProductRequest::query()
                    ->whereKey($requestId)
                    ->where('status', 'pending')
                    ->lockForUpdate()
                    ->first();
                abort_unless($locked && (! $store || (int) $locked->store_id === $store->id), 409, 'The product request is no longer available for a scene.');

                $proposal = $locked->proposal ?? [];
                $previousPath = $proposal['marketing_scene']['path'] ?? null;
                $proposal['marketing_scene'] = [
                    'path' => $scenePath,
                    'theme_id' => $themeId,
                    'status' => 'pending',
                ];
                $locked->forceFill(['proposal' => $proposal])->save();

                if (is_string($previousPath) && $previousPath !== $scenePath) {
                    DB::afterCommit(fn () => $this->sceneGenerationService->deleteMarketingDraftImage($previousPath));
                }

                return $this->map($locked->fresh(['store', 'product', 'resolvedProduct']));
            });
        } catch (Throwable $exception) {
            $this->sceneGenerationService->deleteMarketingDraftImage($scenePath);
            throw $exception;
        }
    }

    /**
     * A pending request is claimed before any related card or balance is read.
     * This makes a second reviewer return the committed decision without applying
     * the location quantity a second time.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function review(User $reviewer, int $requestId, array $data, ?UploadedFile $image = null): array
    {
        $decision = (string) $data['decision'];

        abort_if(ProductRequest::query()->whereKey($requestId)->where('type', 'restock')->exists(), 409, 'Restock requests are read-only in this review flow.');

        $result = DB::transaction(function () use ($reviewer, $requestId, $data, $image, $decision): array {
            app(EnsurePortalGrant::class)->insideTransaction(request());
            $claimed = ProductRequest::query()
                ->whereKey($requestId)
                ->where('status', 'pending')
                ->update(['status' => 'processing']);

            if ($claimed === 0) {
                $existing = ProductRequest::query()->with(['store', 'product', 'resolvedProduct'])->findOrFail($requestId);

                return $this->map($existing);
            }

            $request = ProductRequest::query()->with(['store', 'product'])->findOrFail($requestId);

            if ($decision === 'reject') {
                $proposal = $request->proposal ?? [];
                $proposal = $this->resolveRejectedScene($proposal);
                $request->forceFill([
                    'status' => 'rejected',
                    'decision' => 'reject',
                    'reviewer_id' => $reviewer->id,
                    'reviewer_name' => $this->userName($reviewer),
                    'rejection_reason' => $data['rejection_reason'],
                    'proposal' => $proposal,
                ])->save();

                return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
            }

            if ($decision === 'link') {
                if ($request->type !== 'addition') {
                    throw ValidationException::withMessages(['decision' => 'Only an intake request can be linked to an existing product.']);
                }

                $product = Product::query()->findOrFail((int) $data['linked_product_id']);
                $before = $this->balanceQuantity($product->id, $request->store_id);
                $this->addBalance($product->id, $request->store_id, (int) $request->quantity);
                $after = $this->balanceQuantity($product->id, $request->store_id);

                $proposal = $request->proposal ?? [];
                if (! empty($proposal['marketing_scene'])) {
                    $proposal['marketing_scene'] = $this->resolveRequestScene($request, (bool) ($data['approve_scene'] ?? false));
                }

                $request->forceFill([
                    'status' => 'linked',
                    'decision' => 'link',
                    'reviewer_id' => $reviewer->id,
                    'reviewer_name' => $this->userName($reviewer),
                    'resolved_product_id' => $product->id,
                    'proposal' => $proposal,
                    'impact_before' => $this->impact($request->store, $before),
                    'impact_after' => $this->impact($request->store, $after),
                ])->save();

                return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
            }

            $proposal = $this->finalProposal($request->proposal ?? [], $data, $image);
            $product = $request->product;

            if ($request->type === 'modification') {
                if (! $product) {
                    throw new HttpException(404, 'The requested product no longer exists.');
                }

                $this->applyProposal($product, $proposal);
            } elseif (! $product) {
                $product = $this->createProduct($proposal);
            } elseif ($decision === 'edit') {
                $this->applyProposal($product, $proposal);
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

            if (! empty($proposal['marketing_scene'])) {
                $proposal['marketing_scene'] = $this->resolveRequestScene($request, (bool) ($data['approve_scene'] ?? false));
            }

            $request->forceFill([
                'status' => 'approved',
                'decision' => $decision,
                'reviewer_id' => $reviewer->id,
                'reviewer_name' => $this->userName($reviewer),
                'resolved_product_id' => $product->id,
                'proposal' => $proposal,
                'impact_before' => $before === null ? null : $this->impact($request->store, $before),
                'impact_after' => $after === null ? null : $this->impact($request->store, $after),
            ])->save();

            return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
        });

        if (
            (bool) ($data['approve_scene'] ?? false)
            && in_array($result['status'] ?? null, ['approved', 'linked'], true)
        ) {
            $existing = ProductRequest::query()->findOrFail($requestId);
            if ($existing->decision === $decision) {
                return $this->publishApprovedRequestScene($requestId, $reviewer);
            }
        }

        return $result;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function directAdd(User $actor, Store $store, array $data, ?UploadedFile $image = null): array
    {
        if ($actor->type === 'online-manager') {
            $onlineStoreId = Store::query()->where('system_key', 'online-store')->value('id');

            abort_unless($onlineStoreId && (int) $onlineStoreId === $store->id, 403, 'Online managers can add stock only to the Online store.');
        } elseif ($actor->type === 'admin') {
            abort_unless($store->kind === 'physical' || $store->system_key === 'central-warehouse', 422, 'Choose a physical store or warehouse.');
        } else {
            abort(403);
        }

        return DB::transaction(function () use ($actor, $store, $data, $image): array {
            $proposal = isset($data['product_id']) ? [] : $this->finalProposal($data, [], $image);
            $product = isset($data['product_id'])
                ? Product::query()->findOrFail((int) $data['product_id'])
                : $this->createProduct($proposal);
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
                'store_id' => $store->id,
                'product_id' => $product->id,
                'resolved_product_id' => $product->id,
                'quantity' => (int) $data['quantity'],
                'proposal' => $proposal,
                'decision' => 'direct_add',
                'impact_before' => $this->impact($store, $before),
                'impact_after' => $this->impact($store, $after),
            ]);

            return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
        });
    }

    /** @param array<string, mixed> $base @param array<string, mixed> $overrides @return array<string, mixed> */
    private function finalProposal(array $base, array $overrides, ?UploadedFile $image): array
    {
        $proposal = array_replace($base, array_intersect_key($overrides, array_flip(['name', 'details', 'price'])));

        if ($image) {
            $proposal['image'] = $image->store('product-requests', 'public');
        }

        return $proposal;
    }

    /** @param array<string, mixed> $proposal */
    private function createProduct(array $proposal): Product
    {
        $price = (float) ($proposal['price'] ?? 0);
        $image = $proposal['image'] ?? null;

        if ($image && ! Storage::disk('public')->exists($image)) {
            throw new HttpException(422, 'The submitted product image is no longer available.');
        }

        return Product::query()->create([
            'category_id' => null,
            'name' => (string) $proposal['name'],
            'details' => $proposal['details'] ?? null,
            'old_price' => $price,
            'new_price' => $price,
            'amount' => 0,
            'image' => $image ? $this->publicImageUrl((string) $image) : null,
            'status' => 'active',
            'average_rate' => 0,
            'qr_enabled' => (bool) ($proposal['qr_enabled'] ?? true),
        ]);
    }

    /** @param array<string, mixed> $proposal */
    private function applyProposal(Product $product, array $proposal): void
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
        if (array_key_exists('image', $proposal)) {
            $changes['image'] = $this->publicImageUrl((string) $proposal['image']);
        }

        if ($changes !== []) {
            $product->forceFill($changes)->save();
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

    /** @return array<string, mixed> */
    private function map(ProductRequest $request): array
    {
        $request->loadMissing(['store', 'product', 'resolvedProduct']);
        $proposal = $request->proposal ?? [];
        if (! empty($proposal['image'])) {
            $proposal['image'] = $this->publicImageUrl((string) $proposal['image']);
        }
        if (is_array($proposal['marketing_scene'] ?? null)) {
            $scene = $proposal['marketing_scene'];
            $path = $scene['path'] ?? null;
            $status = $scene['status'] ?? 'pending';
            if ($status === 'approved' && empty($scene['published_at'])) {
                $status = 'approved_pending_publication';
            }
            $proposal['marketing_scene'] = [
                'theme_id' => $scene['theme_id'] ?? null,
                'status' => $status,
                'image_url' => $scene['image_url'] ?? null,
                'preview_url' => is_string($path) && in_array($status, ['pending', 'approved_pending_publication'], true)
                    ? URL::temporarySignedRoute('scene.marketing-request.preview', now()->addMinutes(30), ['productRequest' => $request->id])
                    : null,
            ];
        }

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
            $mapped['transferred_quantity'] = $line->restockAllocations->sum('quantity');
            $progress = RestockProgress::fromAllocations($line->restockAllocations);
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
            DB::afterCommit(fn () => $this->sceneGenerationService->deleteMarketingDraftImage($path));
        }

        return $proposal;
    }

    /** @param array<string, mixed> $scene @return array<string, mixed> */
    private function resolveRequestScene(ProductRequest $request, bool $approve): array
    {
        $path = $request->proposal['marketing_scene']['path'] ?? null;
        $scene = $request->proposal['marketing_scene'];

        if (! $approve || ! is_string($path)) {
            DB::afterCommit(fn () => $this->sceneGenerationService->deleteMarketingDraftImage(is_string($path) ? $path : null));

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

    /**
     * Publish only after the request and its approval decision have committed.
     * If storage is unavailable, keep the approved scene private and let a
     * repeat approval action resume publication without changing stock again.
     *
     * @return array<string, mixed>
     */
    private function publishApprovedRequestScene(int $requestId, User $reviewer): array
    {
        $request = ProductRequest::query()->with(['store', 'product', 'resolvedProduct'])->findOrFail($requestId);
        $proposal = $request->proposal ?? [];
        $scene = $proposal['marketing_scene'] ?? null;
        if (! is_array($scene) || ($scene['status'] ?? null) !== 'approved') {
            return $this->map($request);
        }

        $path = $scene['path'] ?? null;
        if (! is_string($path)) {
            return $this->map($request);
        }

        $product = $request->resolvedProduct ?? $request->product;
        if (! $product) {
            return $this->map($request);
        }

        try {
            $image = $this->sceneGenerationService->publishMarketingDraftImage(
                $path,
                $product->id,
                $reviewer,
                productRequestId: $request->id,
            );
        } catch (Throwable $exception) {
            Log::warning('ProductRequestService::publishApprovedRequestScene could not publish the approved scene.', [
                'product_request_id' => $request->id,
                'user_id' => $reviewer->id,
                'exception' => $exception::class,
            ]);

            return $this->map($request);
        }

        $scene['path'] = null;
        $scene['published_at'] = now()->toISOString();
        $scene['image_url'] = Storage::disk('public')->url($image->image_path);
        $proposal['marketing_scene'] = $scene;
        $request->forceFill(['proposal' => $proposal])->save();
        DB::afterCommit(fn () => $this->sceneGenerationService->deleteMarketingDraftImage($path));

        return $this->map($request->fresh(['store', 'product', 'resolvedProduct']));
    }
}
