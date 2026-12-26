<?php

namespace App\Services\online;

use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OnlineWarehouseAllowance;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Support\ApiPresenter;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Throwable;

class OnlineInventoryService
{
    private const GRANT_ERRORS = [
        'stock' => 'The grant cannot exceed warehouse stock.',
        'missing' => 'This product no longer exists.',
        'failed' => 'This grant was not saved. Try again.',
    ];

    /**
     * @return array<int, array<string, mixed>>
     */
    public function managerProducts(): array
    {
        $products = Product::query()
            ->with(['category', 'productImages'])
            ->orderByDesc('id')
            ->get();

        $onlineStore = $this->onlineStore();
        $sources = $this->sources();
        $snapshots = $this->snapshots($products, $onlineStore, $sources);

        return $products->map(function (Product $product) use ($snapshots): array {
            $snapshot = $snapshots[$product->id];

            return [
                'id' => $product->id,
                'name' => $product->name,
                'name_en' => $product->name_en,
                'english_name' => $product->english_name,
                'max_quantity_per_order' => $product->max_quantity_per_order,
                'details' => $product->details,
                'image' => $product->image,
                'images' => $product->images,
                'price' => (float) ($product->new_price ?? $product->old_price ?? 0),
                'category' => $product->category?->name,
                'category_english_name' => $product->category?->english_name,
                // The edit form opens on the card's category (#325).
                'category_id' => $product->category_id,
                'qr_code' => $product->qr_code,
                'status' => ApiPresenter::normalizeProductStatus($product->status),
                'online_visible' => ! $product->online_hidden,
                'own_stock' => $snapshot['own_stock'],
                'has_site_balance' => $snapshot['has_site_balance'],
                'available_quantity' => $snapshot['available_quantity'],
                'sources' => $snapshot['sources'],
            ];
        })->values()->all();
    }

    /**
     * @return array<int, array{store_id:int,name:string,kind:string,enabled:bool}>
     */
    public function managerSources(): array
    {
        $sources = $this->sources();
        $preferences = OnlineSourcePreference::query()
            ->whereIn('store_id', $sources->modelKeys())
            ->get()
            ->keyBy('store_id');

        $sources = $sources->sort(function (Store $left, Store $right) use ($preferences): int {
            $leftOrder = $preferences->get($left->id)?->sort_order;
            $rightOrder = $preferences->get($right->id)?->sort_order;

            return ($leftOrder === null ? PHP_INT_MAX : (int) $leftOrder)
                <=> ($rightOrder === null ? PHP_INT_MAX : (int) $rightOrder)
                ?: ($left->id <=> $right->id);
        });

        return $sources->map(fn (Store $store): array => [
            'store_id' => $store->id,
            'name' => $store->name,
            'kind' => $store->kind,
            'enabled' => (bool) ($preferences->get($store->id)?->enabled ?? false),
            'sort_order' => $preferences->get($store->id)?->sort_order,
        ])->values()->all();
    }

    /**
     * @param  list<int>  $storeIds
     * @return array<int, array<string, mixed>>
     */
    public function setSourceOrder(array $storeIds): array
    {
        $sources = $this->sources();
        $availableIds = $sources->modelKeys();
        $requestedIds = array_map('intval', $storeIds);
        $expected = $availableIds;
        sort($expected, SORT_NUMERIC);
        $received = $requestedIds;
        sort($received, SORT_NUMERIC);

        if ($expected !== $received) {
            throw ValidationException::withMessages([
                'store_ids' => 'The source order must include every active online source exactly once.',
            ]);
        }

        DB::transaction(function () use ($requestedIds, $availableIds): void {
            $preferences = OnlineSourcePreference::query()
                ->whereIn('store_id', $availableIds)
                ->orderBy('store_id')
                ->lockForUpdate()
                ->get()
                ->keyBy('store_id');

            foreach ($requestedIds as $index => $storeId) {
                $preference = $preferences->get($storeId) ?? new OnlineSourcePreference(['store_id' => $storeId]);
                $preference->forceFill([
                    'enabled' => (bool) $preference->enabled,
                    'sort_order' => $index + 1,
                ])->save();
            }
        });

        return $this->managerSources();
    }

    /**
     * @param  iterable<Product>  $products
     * @return array<int, int>
     */
    public function customerAvailability(iterable $products): array
    {
        $products = $products instanceof Collection ? $products : new Collection($products);

        if ($products->isEmpty()) {
            return [];
        }

        $snapshots = $this->snapshots($products, $this->onlineStore(), $this->sources());

        return $products->mapWithKeys(fn (Product $product): array => [
            $product->id => $product->isHiddenOnline() ? 0 : ($snapshots[$product->id]['has_location_stock']
                ? $snapshots[$product->id]['available_quantity']
                : (int) $product->amount),
        ])->all();
    }

    public function setSourceEnabled(int $storeId, bool $enabled): array
    {
        $store = $this->findSource($storeId);

        $preference = OnlineSourcePreference::query()->updateOrCreate(
            ['store_id' => $store->id],
            ['enabled' => $enabled],
        );

        return [
            'store_id' => $store->id,
            'enabled' => (bool) $preference->enabled,
        ];
    }

    /** @return array{id:int,online_visible:bool} */
    public function setProductOnlineVisible(int $productId, bool $visible): array
    {
        $product = Product::query()->findOrFail($productId);
        $product->forceFill(['online_hidden' => ! $visible])->save();

        return ['id' => $product->id, 'online_visible' => $visible];
    }

    public function setProductSourceVisible(int $productId, int $storeId, bool $visible): array
    {
        $product = Product::query()->findOrFail($productId);
        $store = $this->findSource($storeId);

        $preference = OnlineProductSourcePreference::query()->updateOrCreate(
            ['product_id' => $product->id, 'store_id' => $store->id],
            ['visible' => $visible],
        );

        return [
            'product_id' => $product->id,
            'store_id' => $store->id,
            'visible' => (bool) $preference->visible,
        ];
    }

    /**
     * Stock per location for the review impact table. ADR 0006: the warehouse row carries
     * the quantity offered online now, never the physical warehouse quantity.
     *
     * @return list<array{store_id:int,name:string,kind:string,quantity:int}>
     */
    public function locationStock(?int $productId): array
    {
        if ($productId !== null && ! Product::query()->whereKey($productId)->exists()) {
            throw new NotFoundHttpException('Product not found.');
        }

        $warehouse = $this->warehouse();
        $branches = $this->sources()->reject(fn (Store $store): bool => $store->id === $warehouse->id);
        $stocked = $branches->concat([$this->onlineStore()]);
        $balances = StoreStockBalance::query()
            ->where('product_id', $productId)
            ->whereIn('store_id', $stocked->pluck('id'))
            ->pluck('quantity', 'store_id');
        $row = fn (Store $store, string $kind, int $quantity): array => [
            'store_id' => $store->id, 'name' => $store->name, 'kind' => $kind, 'quantity' => $quantity,
        ];

        return [
            ...$stocked->map(fn (Store $store): array => $row(
                $store,
                $store->system_key === 'online-store' ? 'online' : 'branch',
                (int) $balances->get($store->id, 0),
            ))->values()->all(),
            $row($warehouse, 'warehouse_grant', OnlineWarehouseAllowance::query()->where('product_id', $productId)->first()?->offeredQuantity(
                StoreStockBalance::query()->where('product_id', $productId)->where('store_id', $warehouse->id)->first()?->availableQuantity() ?? 0
            ) ?? 0),
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function warehouseAllowances(): array
    {
        $warehouse = $this->warehouse();
        $balances = StoreStockBalance::query()
            ->where('store_id', $warehouse->id)
            ->get()
            ->keyBy('product_id');
        $allowances = OnlineWarehouseAllowance::query()->get()->keyBy('product_id');
        $productIds = $balances->keys()->merge($allowances->keys())->unique()->values();
        $products = Product::query()
            ->with('category')
            ->whereIn('id', $productIds)
            ->orderBy('id')
            ->get();

        return $products->map(function (Product $product) use ($balances, $allowances): array {
            $balance = $balances->get($product->id);
            $allowance = $allowances->get($product->id);

            return [
                'id' => $product->id,
                'name' => $product->name,
                'image' => $product->image,
                'category' => $product->category?->name,
                'warehouse_quantity' => (int) ($balance?->quantity ?? 0),
                'available_quantity' => $balance?->availableQuantity() ?? 0,
                'offered_quantity' => $allowance?->offeredQuantity($balance?->availableQuantity() ?? 0) ?? 0,
                'granted_quantity' => (int) ($allowance?->granted_quantity ?? 0),
                'consumed_quantity' => (int) ($allowance?->consumed_quantity ?? 0),
                'remaining_quantity' => $allowance?->remainingQuantity() ?? 0,
            ];
        })->values()->all();
    }

    /**
     * @return array<string, int>
     */
    public function setWarehouseAllowance(int $productId, int $quantity): array
    {
        $warehouse = $this->warehouse();
        $product = Product::query()->findOrFail($productId);

        return DB::transaction(function () use ($warehouse, $product, $quantity): array {
            [$balance, $consumed] = $this->lockGrant($warehouse, $product->id);

            if ($quantity > ($balance?->availableQuantity() ?? 0)) {
                throw ValidationException::withMessages(['quantity' => self::GRANT_ERRORS['stock']]);
            }

            return $this->saveGrant($product->id, $quantity, $consumed, $balance);
        });
    }

    /**
     * Saves each grant in its own transaction and reports it, so one bad row never hides what was saved.
     *
     * @param  array<int, array{product_id:int|string, quantity:int|string}>  $grants
     * @return array<int, array<string, int|bool|string>> one result per row, in request order
     */
    public function setWarehouseAllowances(array $grants): array
    {
        $warehouse = $this->warehouse();

        return array_map(function (array $grant) use ($warehouse): array {
            $productId = (int) $grant['product_id'];
            $quantity = (int) $grant['quantity'];

            try {
                return DB::transaction(function () use ($warehouse, $productId, $quantity): array {
                    if (! Product::query()->whereKey($productId)->exists()) {
                        return $this->rejectedGrant($productId, 'missing');
                    }

                    [$balance, $consumed] = $this->lockGrant($warehouse, $productId);

                    return $quantity > ($balance?->availableQuantity() ?? 0)
                        ? $this->rejectedGrant($productId, 'stock', $balance)
                        : ['product_id' => $productId, 'saved' => true] + $this->saveGrant($productId, $quantity, $consumed, $balance);
                });
            } catch (Throwable $exception) {
                // Earlier rows are already committed: report this one instead of failing the whole response.
                Log::error('OnlineInventoryService.setWarehouseAllowances: grant not saved', [
                    'product_id' => $productId,
                    'exception' => $exception::class,
                ]);

                return $this->rejectedGrant($productId, 'failed');
            }
        }, $grants);
    }

    /** @return array<string, int|bool|string> */
    private function rejectedGrant(int $productId, string $errorCode, ?StoreStockBalance $balance = null): array
    {
        return ['product_id' => $productId, 'saved' => false]
            + ($errorCode === 'stock' ? ['warehouse_quantity' => (int) ($balance?->quantity ?? 0), 'available_quantity' => $balance?->availableQuantity() ?? 0] : [])
            + ['error_code' => $errorCode, 'error' => self::GRANT_ERRORS[$errorCode]];
    }

    /**
     * Locks one product's warehouse balance and grant; call inside a transaction.
     *
     * @return array{0: StoreStockBalance|null, 1: int} the balance and the units already sold from the grant
     */
    private function lockGrant(Store $warehouse, int $productId): array
    {
        $balance = StoreStockBalance::query()
            ->where('product_id', $productId)
            ->where('store_id', $warehouse->id)
            ->lockForUpdate()
            ->first();
        $allowance = OnlineWarehouseAllowance::query()
            ->where('product_id', $productId)
            ->lockForUpdate()
            ->first();

        return [$balance, (int) ($allowance?->consumed_quantity ?? 0)];
    }

    /**
     * Stores the offered quantity on top of what was already sold, so cancellations can still give units back.
     *
     * @return array<string, int>
     */
    private function saveGrant(int $productId, int $offered, int $consumed, ?StoreStockBalance $balance): array
    {
        $allowance = OnlineWarehouseAllowance::query()->updateOrCreate(
            ['product_id' => $productId],
            ['granted_quantity' => $consumed + $offered],
        );
        // A first grant relies on the column default for consumed units.
        $allowance->consumed_quantity ??= $consumed;

        return [
            'warehouse_quantity' => (int) ($balance?->quantity ?? 0),
            'available_quantity' => $balance?->availableQuantity() ?? 0,
            'granted_quantity' => (int) $allowance->granted_quantity,
            'remaining_quantity' => $allowance->remainingQuantity(),
            'offered_quantity' => $allowance->offeredQuantity($balance?->availableQuantity() ?? 0),
        ];
    }

    /**
     * @param  Collection<int, Product>  $products
     * @param  Collection<int, Store>  $sources
     * @return array<int, array{own_stock:int,has_site_balance:bool,available_quantity:int,has_location_stock:bool,sources:array<int,array<string,mixed>>}>
     */
    private function snapshots(Collection $products, Store $onlineStore, Collection $sources): array
    {
        $productIds = $products->modelKeys();
        $balances = StoreStockBalance::query()
            ->with('store')
            ->whereIn('product_id', $productIds)
            ->get()
            ->groupBy('product_id');
        $sourceIds = $sources->modelKeys();
        $enabledPreferences = OnlineSourcePreference::query()
            ->whereIn('store_id', $sourceIds)
            ->pluck('enabled', 'store_id');
        $visiblePreferences = OnlineProductSourcePreference::query()
            ->whereIn('product_id', $productIds)
            ->whereIn('store_id', $sourceIds)
            ->get()
            ->groupBy('product_id');
        $allowances = OnlineWarehouseAllowance::query()
            ->whereIn('product_id', $productIds)
            ->get()
            ->keyBy('product_id');

        $snapshots = [];

        foreach ($products as $product) {
            $productBalances = $balances->get($product->id, collect())->keyBy('store_id');
            $ownBalance = $productBalances->get($onlineStore->id);
            $ownStock = (int) ($ownBalance?->quantity ?? 0);
            $ownAvailable = $ownBalance?->availableQuantity() ?? 0;
            $hasLocationStock = $productBalances->isNotEmpty();
            $allowance = $allowances->get($product->id);
            $remainingWarehouseGrant = $allowance?->remainingQuantity() ?? 0;
            $productPreferences = $visiblePreferences->get($product->id, collect())->keyBy('store_id');
            $availableQuantity = $ownAvailable;
            $mappedSources = [];

            foreach ($sources as $source) {
                $balance = $productBalances->get($source->id);
                $quantity = (int) ($balance?->quantity ?? 0);
                $availableAtSource = $balance?->availableQuantity() ?? 0;
                $enabled = (bool) $enabledPreferences->get($source->id, false);
                $visible = (bool) ($productPreferences->get($source->id)?->visible ?? false);
                $sourceAvailable = $source->system_key === 'central-warehouse'
                    ? min($availableAtSource, $remainingWarehouseGrant)
                    : $availableAtSource;
                $selectedQuantity = $enabled && $visible ? $sourceAvailable : 0;
                $availableQuantity += $selectedQuantity;

                $mappedSource = [
                    'store_id' => $source->id,
                    'name' => $source->name,
                    'kind' => $source->kind,
                    'enabled' => $enabled,
                    'visible' => $visible,
                    'available_quantity' => $selectedQuantity,
                ];

                if ($source->system_key === 'central-warehouse') {
                    $mappedSource['granted_quantity'] = (int) ($allowance?->granted_quantity ?? 0);
                    $mappedSource['warehouse_allowance_remaining'] = $remainingWarehouseGrant;
                    $mappedSource['offered_quantity'] = $allowance?->offeredQuantity($availableAtSource) ?? 0;
                } else {
                    $mappedSource['location_quantity'] = $quantity;
                }

                $mappedSources[] = $mappedSource;
            }

            $snapshots[$product->id] = [
                'own_stock' => $ownStock,
                'has_site_balance' => $ownBalance !== null,
                'available_quantity' => $availableQuantity,
                'has_location_stock' => $hasLocationStock,
                'sources' => $mappedSources,
            ];
        }

        return $snapshots;
    }

    private function onlineStore(): Store
    {
        return Store::query()->where('system_key', 'online-store')->firstOrFail();
    }

    private function warehouse(): Store
    {
        return Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
    }

    /**
     * @return Collection<int, Store>
     */
    private function sources(): Collection
    {
        return Store::query()
            ->where(function ($query): void {
                $query->where('kind', 'physical')
                    ->orWhere('system_key', 'central-warehouse');
            })
            ->orderBy('id')
            ->get()
            ->filter(fn (Store $store): bool => ApiPresenter::normalizeStoreStatus($store->status) === 'active')
            ->values();
    }

    private function findSource(int $storeId): Store
    {
        return $this->sources()->firstWhere('id', $storeId)
            ?? throw new NotFoundHttpException;
    }
}
