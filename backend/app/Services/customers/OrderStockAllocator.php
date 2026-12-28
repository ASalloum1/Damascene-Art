<?php

namespace App\Services\customers;

use App\Exceptions\StockUnavailableException;
use App\Models\Cart;
use App\Models\OnlineProductSourcePreference;
use App\Models\OnlineSourcePreference;
use App\Models\OnlineWarehouseAllowance;
use App\Models\OrderItemAllocation;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Support\ApiPresenter;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Support\Collection;
use Symfony\Component\HttpKernel\Exception\HttpException;

class OrderStockAllocator
{
    /**
     * Reserve every cart line together and persist the source of each unit.
     * The caller must wrap this method in the order transaction.
     *
     * @return list<OrderItemAllocation>
     */
    public function allocate(Cart $cart): array
    {
        $lines = $cart->productCarts->sortBy('id')->values();
        $demands = $lines
            ->filter(fn (ProductCart $line): bool => $line->product_id !== null)
            ->groupBy('product_id')
            ->map(fn (Collection $productLines): int => (int) $productLines->sum('count'));
        $productIds = $demands->keys()->map(fn ($id): int => (int) $id)->sort()->values();
        $products = $productIds->isEmpty()
            ? collect()
            : Product::query()
                ->with('category')
                ->whereIn('id', $productIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');
        foreach ($lines as $line) {
            $line->setRelation('product', $line->product_id === null ? null : $products->get($line->product_id));
        }

        $missingLines = $lines->filter(fn (ProductCart $line): bool => ! $line->product || $line->product->isHiddenOnline());
        if ($missingLines->isNotEmpty()) {
            throw new StockUnavailableException($missingLines->map(fn (ProductCart $line): array => [
                'product_id' => $line->product_id ? (int) $line->product_id : null,
                'name' => $line->product?->name ?? 'منتج غير متاح',
                'requested_quantity' => (int) $line->count,
                'available_quantity' => 0,
            ])->values()->all());
        }

        foreach ($demands as $productId => $_requested) {
            $product = $products->get((int) $productId);
            if (! $product?->isCustomerVisible()) {
                throw new HttpException(409, 'A product in the cart is no longer available.');
            }
        }

        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $sources = $this->activeSources();
        $sourceIds = $sources->modelKeys();
        $balances = StoreStockBalance::query()
            ->whereIn('product_id', $productIds)
            ->orderBy('product_id')
            ->orderBy('store_id')
            ->lockForUpdate()
            ->get()
            ->groupBy('product_id')
            ->map(fn (Collection $productBalances) => $productBalances->keyBy('store_id'));
        $sourcePreferences = OnlineSourcePreference::query()
            ->whereIn('store_id', $sourceIds)
            ->orderBy('store_id')
            ->lockForUpdate()
            ->get()
            ->keyBy('store_id');
        $productPreferences = OnlineProductSourcePreference::query()
            ->whereIn('product_id', $productIds)
            ->whereIn('store_id', $sourceIds)
            ->orderBy('product_id')
            ->orderBy('store_id')
            ->lockForUpdate()
            ->get()
            ->keyBy(fn (OnlineProductSourcePreference $preference): string => $this->preferenceKey(
                (int) $preference->product_id,
                (int) $preference->store_id,
            ));
        $allowances = OnlineWarehouseAllowance::query()
            ->whereIn('product_id', $productIds)
            ->orderBy('product_id')
            ->lockForUpdate()
            ->get()
            ->keyBy('product_id');

        $sourceOrder = $sources->sort(function (Store $left, Store $right) use ($sourcePreferences): int {
            $leftOrder = $sourcePreferences->get($left->id)?->sort_order;
            $rightOrder = $sourcePreferences->get($right->id)?->sort_order;

            return ($leftOrder === null ? PHP_INT_MAX : (int) $leftOrder)
                <=> ($rightOrder === null ? PHP_INT_MAX : (int) $rightOrder)
                ?: ($left->id <=> $right->id);
        })->values();

        $plans = [];
        $legacyDeductions = [];
        $shortages = [];
        $residualDemands = [];
        $sourceStock = [];

        foreach ($demands as $productId => $requested) {
            $productId = (int) $productId;
            /** @var Product $product */
            $product = $products->get($productId);
            $productBalances = $balances->get($productId, collect());

            if ($productBalances->isEmpty()) {
                $available = max(0, (int) $product->amount);
                if ($available < $requested) {
                    $shortages[] = $this->shortage($product, (int) $requested, $available);

                    continue;
                }

                $plans[$productId] = [[
                    // Legacy stock sells online only; a category never places it (ADR 0043).
                    'store_id' => (int) $onlineStore->id,
                    'quantity' => (int) $requested,
                    'stock_type' => 'legacy',
                ]];
                $legacyDeductions[$productId] = (int) $requested;

                continue;
            }

            $onlineBalance = $productBalances->get($onlineStore->id);
            $onlineQuantity = $onlineBalance?->availableQuantity() ?? 0;
            $fromOnline = min((int) $requested, $onlineQuantity);
            $plans[$productId] = $fromOnline > 0 ? [[
                'store_id' => (int) $onlineStore->id,
                'quantity' => $fromOnline,
                'stock_type' => 'location',
            ]] : [];
            $remaining = (int) $requested - $fromOnline;

            if ($remaining === 0) {
                continue;
            }

            $residualDemands[$productId] = $remaining;
            $allowance = $allowances->get($productId);
            foreach ($sourceOrder as $source) {
                $globalPreference = $sourcePreferences->get($source->id);
                $productPreference = $productPreferences->get($this->preferenceKey($productId, (int) $source->id));
                if (! $globalPreference?->enabled || ! $productPreference?->visible) {
                    continue;
                }

                $physicalQuantity = $productBalances->get($source->id)?->availableQuantity() ?? 0;
                $available = $source->system_key === 'central-warehouse'
                    ? min($physicalQuantity, $allowance?->remainingQuantity() ?? 0)
                    : $physicalQuantity;

                if ($available > 0) {
                    $sourceStock[$source->id][$productId] = $available;
                }
            }

            $available = $onlineQuantity;
            foreach ($sourceStock as $stockByProduct) {
                $available += (int) ($stockByProduct[$productId] ?? 0);
            }

            if ($available < $requested) {
                $shortages[] = $this->shortage($product, (int) $requested, $available);
            }
        }

        if ($shortages !== []) {
            throw new StockUnavailableException($shortages);
        }

        if ($residualDemands !== []) {
            $pickupPlan = $this->minimumSourcePlan($residualDemands, $sourceStock, $sourceOrder);
            if ($pickupPlan === null) {
                foreach ($residualDemands as $productId => $_remaining) {
                    $product = $products->get($productId);
                    $available = $balances->get($productId)?->get($onlineStore->id)?->availableQuantity() ?? 0;
                    foreach ($sourceStock as $stockByProduct) {
                        $available += (int) ($stockByProduct[$productId] ?? 0);
                    }
                    $shortages[] = $this->shortage($product, (int) $demands[$productId], $available);
                }
                throw new StockUnavailableException($shortages);
            }

            foreach ($pickupPlan as $productId => $allocations) {
                array_push($plans[$productId], ...$allocations);
            }
        }

        $this->deductBalances($plans, $legacyDeductions, $products);
        $this->consumeWarehouseAllowances($plans, $sourceOrder, $products);

        return $this->persistLineAllocations($lines, $plans, (int) $onlineStore->id);
    }

    /**
     * @return list<array{store_id:int,name:string,kind:string,available_quantity:int,stock_type:string}>
     */
    public function suggestedAlternativeSources(OrderItemAllocation $allocation): array
    {
        return $this->alternativesFor(new EloquentCollection([$allocation]))[$allocation->id];
    }

    /**
     * The other places that could send each of these pieces, the best one first. The stock is read once for all of them.
     *
     * @param  EloquentCollection<int, OrderItemAllocation>  $pieces
     * @return array<int, list<array{store_id:int,name:string,kind:string,available_quantity:int,stock_type:string}>> by the piece's id
     */
    public function alternativesFor(EloquentCollection $pieces): array
    {
        if ($pieces->isEmpty()) {
            return [];
        }

        $pieces->loadMissing(['productCart.product', 'productCart.allocations']);
        $productIds = $pieces->map(fn (OrderItemAllocation $piece): ?int => $piece->productCart?->product?->id)->filter()->unique()->values();
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $sources = $this->activeSources();
        $sourceIds = $sources->modelKeys();
        $sourcePreferences = OnlineSourcePreference::query()->whereIn('store_id', $sourceIds)->get()->keyBy('store_id');
        $byProduct = fn (Builder $rows): Collection => $rows->whereIn('product_id', $productIds)->get()
            ->groupBy('product_id')->map(fn (Collection $ofProduct): Collection => $ofProduct->keyBy('store_id'));
        $productPreferences = $byProduct(OnlineProductSourcePreference::query()->whereIn('store_id', $sourceIds));
        $balances = $byProduct(StoreStockBalance::query()->whereIn('store_id', [...$sourceIds, $onlineStore->id]));
        $allowances = OnlineWarehouseAllowance::query()->whereIn('product_id', $productIds)->get()->keyBy('product_id');
        $sourceOrder = $sources->sort(function (Store $left, Store $right) use ($sourcePreferences): int {
            $leftOrder = $sourcePreferences->get($left->id)?->sort_order;
            $rightOrder = $sourcePreferences->get($right->id)?->sort_order;

            return ($leftOrder === null ? PHP_INT_MAX : (int) $leftOrder)
                <=> ($rightOrder === null ? PHP_INT_MAX : (int) $rightOrder)
                ?: ($left->id <=> $right->id);
        })->values();
        $chosen = $sourceOrder->filter(fn (Store $source): bool => (bool) $sourcePreferences->get($source->id)?->enabled);

        return $pieces->mapWithKeys(function (OrderItemAllocation $piece) use ($onlineStore, $chosen, $sourceOrder, $productPreferences, $balances, $allowances): array {
            $product = $piece->productCart?->product;

            return [$piece->id => $product ? $this->alternativesOf(
                $piece,
                $onlineStore,
                $chosen->filter(fn (Store $source): bool => (bool) $productPreferences->get($product->id)?->get($source->id)?->visible),
                $sourceOrder,
                $balances->get($product->id) ?? collect(),
                $allowances->get($product->id),
            ) : []];
        })->all();
    }

    /**
     * @param  Collection<int, Store>  $sources  the places that sell this product online
     * @param  Collection<int, Store>  $sourceOrder
     * @param  Collection<int, StoreStockBalance>  $balances  of this product, by place
     * @return list<array{store_id:int,name:string,kind:string,available_quantity:int,stock_type:string}>
     */
    private function alternativesOf(OrderItemAllocation $piece, Store $onlineStore, Collection $sources, Collection $sourceOrder, Collection $balances, ?OnlineWarehouseAllowance $allowance): array
    {
        $quantity = (int) $piece->quantity;
        // A place that is on the line already is no other source, except when its pieces went missing on the way and it never
        // said that it is short itself: it may have more of them, or find them (ADR 0064).
        $usedStoreIds = $piece->productCart->allocations->groupBy('store_id')
            ->reject(fn (Collection $rows): bool => $rows->contains(fn (OrderItemAllocation $row): bool => $row->wentMissingOnTheWay())
                && $rows->every(fn (OrderItemAllocation $row): bool => $row->shortage_reported_at === null || $row->wentMissingOnTheWay()))
            ->keys()->all();
        $source = fn (Store $store, int $available): array => [
            'store_id' => (int) $store->id,
            'name' => $store->name,
            'kind' => $store->kind,
            'available_quantity' => $available,
            'stock_type' => 'location',
        ];
        $own = [];
        $onlineQuantity = $balances->get($onlineStore->id)?->availableQuantity() ?? 0;
        if (! in_array((int) $onlineStore->id, $usedStoreIds, true) && $onlineQuantity >= $quantity) {
            $own[] = $source($onlineStore, $onlineQuantity);
        }

        $external = [];
        foreach ($sources as $store) {
            if (in_array((int) $store->id, $usedStoreIds, true)) {
                continue;
            }

            $physicalQuantity = $balances->get($store->id)?->availableQuantity() ?? 0;
            $available = $store->system_key === 'central-warehouse'
                ? min($physicalQuantity, $allowance?->remainingQuantity() ?? 0)
                : $physicalQuantity;
            if ($available >= $quantity) {
                $external[] = $source($store, $available);
            }
        }
        usort($external, fn (array $left, array $right): int => ($right['available_quantity'] <=> $left['available_quantity'])
            ?: ($this->sourceOrderIndex($left['store_id'], $sourceOrder) <=> $this->sourceOrderIndex($right['store_id'], $sourceOrder)));

        return [...$own, ...$external];
    }

    /**
     * @param  array<int, int>  $demands
     * @param  array<int, array<int, int>>  $sourceStock
     * @param  Collection<int, Store>  $sourceOrder
     * @return array<int, list<array{store_id:int,quantity:int,stock_type:string}>>|null
     */
    private function minimumSourcePlan(array $demands, array $sourceStock, Collection $sourceOrder): ?array
    {
        $productIds = array_map('intval', array_keys($demands));
        sort($productIds, SORT_NUMERIC);
        $sourceIds = array_values(array_map('intval', array_keys($sourceStock)));
        $sourceIds = array_values(array_filter($sourceIds, fn (int $id): bool => $sourceOrder->contains('id', $id)));
        $sourceIds = array_values(array_filter($sourceIds, function (int $sourceId) use ($sourceStock, $demands): bool {
            foreach ($demands as $productId => $_) {
                if (($sourceStock[$sourceId][$productId] ?? 0) > 0) {
                    return true;
                }
            }

            return false;
        }));
        usort($sourceIds, fn (int $left, int $right): int => $this->sourceOrderIndex($left, $sourceOrder)
            <=> $this->sourceOrderIndex($right, $sourceOrder));

        if ($sourceIds === []) {
            return null;
        }

        for ($targetCount = 1; $targetCount <= count($sourceIds); $targetCount++) {
            $bestPlan = null;
            $search = function (int $start, array $selected, array $covered) use (
                &$search,
                &$bestPlan,
                $targetCount,
                $sourceIds,
                $sourceStock,
                $demands,
                $productIds,
                $sourceOrder,
            ): void {
                if ($this->covers($covered, $demands)) {
                    if (count($selected) === $targetCount) {
                        $candidate = $this->allocateFromSources($selected, $demands, $sourceStock, $sourceOrder);
                        if ($bestPlan === null || $this->prefersPlan($candidate, $bestPlan, $productIds, $sourceStock, $sourceOrder)) {
                            $bestPlan = $candidate;
                        }
                    }

                    return;
                }

                $remainingSources = count($sourceIds) - $start;
                if (count($selected) >= $targetCount || count($selected) + $remainingSources < $targetCount) {
                    return;
                }

                foreach ($demands as $productId => $demand) {
                    $possible = (int) ($covered[$productId] ?? 0);
                    for ($index = $start; $index < count($sourceIds); $index++) {
                        $possible += (int) ($sourceStock[$sourceIds[$index]][$productId] ?? 0);
                    }
                    if ($possible < $demand) {
                        return;
                    }
                }

                for ($index = $start; $index < count($sourceIds); $index++) {
                    $sourceId = $sourceIds[$index];
                    $nextCovered = $covered;
                    foreach ($demands as $productId => $_) {
                        $nextCovered[$productId] = (int) ($nextCovered[$productId] ?? 0)
                            + (int) ($sourceStock[$sourceId][$productId] ?? 0);
                    }
                    $search($index + 1, [...$selected, $sourceId], $nextCovered);
                }
            };

            $search(0, [], []);
            if ($bestPlan !== null) {
                return $bestPlan;
            }
        }

        return null;
    }

    /** @param array<int,int> $covered @param array<int,int> $demands */
    private function covers(array $covered, array $demands): bool
    {
        foreach ($demands as $productId => $demand) {
            if (($covered[$productId] ?? 0) < $demand) {
                return false;
            }
        }

        return true;
    }

    /**
     * @param  list<int>  $selected
     * @param  array<int, int>  $demands
     * @param  array<int, array<int, int>>  $sourceStock
     * @param  Collection<int, Store>  $sourceOrder
     * @return array<int, list<array{store_id:int,quantity:int,stock_type:string}>>
     */
    private function allocateFromSources(array $selected, array $demands, array $sourceStock, Collection $sourceOrder): array
    {
        $plan = [];
        foreach ($demands as $productId => $demand) {
            $choices = array_values(array_filter($selected, fn (int $sourceId): bool => ($sourceStock[$sourceId][$productId] ?? 0) > 0));
            usort($choices, fn (int $left, int $right): int => ((int) ($sourceStock[$right][$productId] ?? 0) <=> (int) ($sourceStock[$left][$productId] ?? 0))
                ?: ($this->sourceOrderIndex($left, $sourceOrder) <=> $this->sourceOrderIndex($right, $sourceOrder))
            );

            $remaining = (int) $demand;
            foreach ($choices as $sourceId) {
                $quantity = min($remaining, (int) $sourceStock[$sourceId][$productId]);
                if ($quantity > 0) {
                    $plan[$productId][] = [
                        'store_id' => $sourceId,
                        'quantity' => $quantity,
                        'stock_type' => 'location',
                    ];
                    $remaining -= $quantity;
                }
                if ($remaining === 0) {
                    break;
                }
            }
        }

        return $plan;
    }

    /**
     * @param  array<int, list<array{store_id:int,quantity:int,stock_type:string}>>  $candidate
     * @param  array<int, list<array{store_id:int,quantity:int,stock_type:string}>>  $current
     * @param  list<int>  $productIds
     * @param  array<int, array<int, int>>  $sourceStock
     * @param  Collection<int, Store>  $sourceOrder
     */
    private function prefersPlan(array $candidate, array $current, array $productIds, array $sourceStock, Collection $sourceOrder): bool
    {
        foreach ($productIds as $productId) {
            $choices = array_keys(array_filter(
                $sourceStock,
                fn (array $stockByProduct): bool => ($stockByProduct[$productId] ?? 0) > 0,
            ));
            usort($choices, fn (int $left, int $right): int => ((int) ($sourceStock[$right][$productId] ?? 0) <=> (int) ($sourceStock[$left][$productId] ?? 0))
                ?: ($this->sourceOrderIndex($left, $sourceOrder) <=> $this->sourceOrderIndex($right, $sourceOrder))
            );

            foreach ($choices as $sourceId) {
                $candidateCount = $this->quantityFrom($candidate[$productId] ?? [], $sourceId);
                $currentCount = $this->quantityFrom($current[$productId] ?? [], $sourceId);
                if ($candidateCount !== $currentCount) {
                    return $candidateCount > $currentCount;
                }
            }
        }

        return false;
    }

    private function sourceOrderIndex(int $sourceId, Collection $sourceOrder): int
    {
        return (int) $sourceOrder->search(fn (Store $source): bool => (int) $source->id === $sourceId);
    }

    /** @param list<array{store_id:int,quantity:int,stock_type:string}> $allocations */
    private function quantityFrom(array $allocations, int $storeId): int
    {
        foreach ($allocations as $allocation) {
            if ($allocation['store_id'] === $storeId) {
                return $allocation['quantity'];
            }
        }

        return 0;
    }

    /**
     * @param  array<int, list<array{store_id:int,quantity:int,stock_type:string}>>  $plans
     * @param  array<int, int>  $legacyDeductions
     * @param  Collection<int, Product>  $products
     */
    private function deductBalances(array $plans, array $legacyDeductions, Collection $products): void
    {
        $deductions = [];
        foreach ($plans as $productId => $allocations) {
            foreach ($allocations as $allocation) {
                if ($allocation['stock_type'] === 'location') {
                    $key = $productId.':'.$allocation['store_id'];
                    $deductions[$key] = [
                        'product_id' => (int) $productId,
                        'store_id' => (int) $allocation['store_id'],
                        'quantity' => (int) ($deductions[$key]['quantity'] ?? 0) + (int) $allocation['quantity'],
                    ];
                }
            }
        }
        usort($deductions, fn (array $left, array $right): int => ($left['product_id'] <=> $right['product_id']) ?: ($left['store_id'] <=> $right['store_id'])
        );

        foreach ($deductions as $deduction) {
            $affected = StoreStockBalance::query()
                ->where('product_id', $deduction['product_id'])
                ->where('store_id', $deduction['store_id'])
                ->whereRaw('quantity - reserved_quantity >= ?', [$deduction['quantity']])
                ->decrement('quantity', $deduction['quantity'], ['updated_at' => now()]);

            if ($affected !== 1) {
                $product = $products->get($deduction['product_id']);
                throw new StockUnavailableException([$this->shortage(
                    $product,
                    (int) $deduction['quantity'],
                    StoreStockBalance::query()
                        ->where('product_id', $deduction['product_id'])
                        ->where('store_id', $deduction['store_id'])
                        ->first()?->availableQuantity() ?? 0,
                )]);
            }
        }

        foreach ($legacyDeductions as $productId => $quantity) {
            $affected = Product::query()
                ->whereKey($productId)
                ->where('amount', '>=', $quantity)
                ->decrement('amount', $quantity, ['updated_at' => now()]);

            if ($affected !== 1) {
                $product = Product::query()->find($productId);
                throw new StockUnavailableException([$this->shortage($product, $quantity, (int) ($product?->amount ?? 0))]);
            }

            Product::query()
                ->whereKey($productId)
                ->where('amount', 0)
                ->update(['status' => 'out_of_stock']);
        }
    }

    /**
     * @param  array<int, list<array{store_id:int,quantity:int,stock_type:string}>>  $plans
     * @param  Collection<int, Store>  $sourceOrder
     * @param  Collection<int, Product>  $products
     */
    private function consumeWarehouseAllowances(array $plans, Collection $sourceOrder, Collection $products): void
    {
        $warehouse = $sourceOrder->firstWhere('system_key', 'central-warehouse');
        if (! $warehouse) {
            return;
        }

        foreach ($plans as $productId => $allocations) {
            $quantity = collect($allocations)
                ->filter(fn (array $allocation): bool => $allocation['store_id'] === (int) $warehouse->id)
                ->sum('quantity');
            if ($quantity === 0) {
                continue;
            }

            $affected = OnlineWarehouseAllowance::query()
                ->where('product_id', $productId)
                ->whereRaw('consumed_quantity + ? <= granted_quantity', [$quantity])
                ->increment('consumed_quantity', $quantity, ['updated_at' => now()]);

            if ($affected !== 1) {
                throw new StockUnavailableException([$this->shortage(
                    $products->get($productId),
                    (int) $quantity,
                    0,
                )]);
            }
        }
    }

    /**
     * @param  Collection<int, ProductCart>  $lines
     * @param  array<int, list<array{store_id:int,quantity:int,stock_type:string}>>  $plans
     * @return list<OrderItemAllocation>
     */
    private function persistLineAllocations(Collection $lines, array $plans, int $onlineStoreId): array
    {
        $created = [];
        foreach ($plans as $productId => $allocations) {
            $remainingAllocations = $allocations;
            foreach ($lines->where('product_id', $productId) as $line) {
                $lineRemaining = (int) $line->count;
                foreach ($remainingAllocations as &$allocation) {
                    if ($lineRemaining === 0) {
                        break;
                    }

                    $quantity = min($lineRemaining, $allocation['quantity']);
                    if ($quantity === 0) {
                        continue;
                    }

                    $created[] = OrderItemAllocation::query()->create([
                        'product_cart_id' => $line->id,
                        'store_id' => $allocation['store_id'],
                        'quantity' => $quantity,
                        'stock_type' => $allocation['stock_type'],
                        'fulfillment_status' => (int) $allocation['store_id'] === $onlineStoreId ? 'received' : 'reserved',
                    ]);
                    $allocation['quantity'] -= $quantity;
                    $lineRemaining -= $quantity;
                }
                unset($allocation);
            }
        }

        return $created;
    }

    /** @return Collection<int, Store> */
    private function activeSources(): Collection
    {
        return Store::query()
            ->where(fn ($query) => $query->where('kind', 'physical')->orWhere('system_key', 'central-warehouse'))
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->filter(fn (Store $store): bool => ApiPresenter::normalizeStoreStatus($store->status) === 'active')
            ->values();
    }

    private function preferenceKey(int $productId, int $storeId): string
    {
        return $productId.':'.$storeId;
    }

    /** @return array{product_id:int|null,name:string,requested_quantity:int,available_quantity:int} */
    private function shortage(?Product $product, int $requested, int $available): array
    {
        return [
            'product_id' => $product?->id ? (int) $product->id : null,
            'name' => $product?->name ?? 'منتج غير متاح',
            'requested_quantity' => $requested,
            'available_quantity' => $available,
        ];
    }
}
