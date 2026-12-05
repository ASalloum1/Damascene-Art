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
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

class OnlineInventoryService
{
    /**
     * @return array<int, array<string, mixed>>
     */
    public function managerProducts(): array
    {
        $products = Product::query()
            ->with('category')
            ->orderBy('id')
            ->get();

        $onlineStore = $this->onlineStore();
        $sources = $this->sources();
        $snapshots = $this->snapshots($products, $onlineStore, $sources);

        return $products->map(function (Product $product) use ($snapshots): array {
            $snapshot = $snapshots[$product->id];

            return [
                'id' => $product->id,
                'name' => $product->name,
                'details' => $product->details,
                'image' => $product->image,
                'price' => (float) ($product->new_price ?? $product->old_price ?? 0),
                'category' => $product->category?->name,
                'own_stock' => $snapshot['own_stock'],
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
            $product->id => $snapshots[$product->id]['has_location_stock']
                ? $snapshots[$product->id]['available_quantity']
                : (int) $product->amount,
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
     * the admin's grant to the online store, never the physical warehouse quantity.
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
            $row($warehouse, 'warehouse_grant', (int) OnlineWarehouseAllowance::query()->where('product_id', $productId)->value('granted_quantity')),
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
            [$physicalQuantity, $error] = $this->lockGrant($warehouse, $product->id, $quantity);

            if ($error !== null) {
                throw ValidationException::withMessages(['quantity' => $error]);
            }

            return $this->saveGrant($product->id, $quantity, $physicalQuantity);
        });
    }

    /**
     * Saves every grant or none; each invalid row is reported under grants.{index}.quantity.
     *
     * @param  array<int, array{product_id:int|string, quantity:int|string}>  $grants
     * @return array<int, array<string, int>>
     */
    public function setWarehouseAllowances(array $grants): array
    {
        $warehouse = $this->warehouse();

        return DB::transaction(function () use ($warehouse, $grants): array {
            $physical = [];
            $errors = [];

            // Lock in product order so two overlapping batches cannot deadlock.
            foreach (collect($grants)->sortBy('product_id') as $index => $grant) {
                [$physical[$index], $error] = $this->lockGrant($warehouse, (int) $grant['product_id'], (int) $grant['quantity']);

                if ($error !== null) {
                    $errors["grants.{$index}.quantity"] = $error;
                }
            }

            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }

            return array_map(fn (array $grant, int $index): array => ['product_id' => (int) $grant['product_id']]
                + $this->saveGrant((int) $grant['product_id'], (int) $grant['quantity'], $physical[$index]), $grants, array_keys($grants));
        });
    }

    /**
     * Locks one product's warehouse balance and grant; call inside a transaction.
     *
     * @return array{0: int, 1: string|null} physical quantity and why the grant is not allowed
     */
    private function lockGrant(Store $warehouse, int $productId, int $quantity): array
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
        $physicalQuantity = (int) ($balance?->quantity ?? 0);
        $error = match (true) {
            $quantity > $physicalQuantity => 'The grant cannot exceed warehouse stock.',
            $quantity < (int) ($allowance?->consumed_quantity ?? 0) => 'The grant cannot be lower than stock already consumed.',
            default => null,
        };

        return [$physicalQuantity, $error];
    }

    /** @return array<string, int> */
    private function saveGrant(int $productId, int $quantity, int $physicalQuantity): array
    {
        $allowance = OnlineWarehouseAllowance::query()->updateOrCreate(
            ['product_id' => $productId],
            ['granted_quantity' => $quantity],
        );

        return [
            'warehouse_quantity' => $physicalQuantity,
            'granted_quantity' => (int) $allowance->granted_quantity,
            'remaining_quantity' => $allowance->remainingQuantity(),
        ];
    }

    /**
     * @param  Collection<int, Product>  $products
     * @param  Collection<int, Store>  $sources
     * @return array<int, array{own_stock:int,available_quantity:int,has_location_stock:bool,sources:array<int,array<string,mixed>>}>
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
                } else {
                    $mappedSource['location_quantity'] = $quantity;
                }

                $mappedSources[] = $mappedSource;
            }

            $snapshots[$product->id] = [
                'own_stock' => $ownStock,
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
