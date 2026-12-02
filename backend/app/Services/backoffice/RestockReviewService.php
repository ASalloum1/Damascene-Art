<?php

namespace App\Services\backoffice;

use App\Models\InStoreSaleItem;
use App\Models\OrderItemAllocation;
use App\Models\ProductRequest;
use App\Models\RestockRequestAllocation;
use App\Models\RestockRequestEvent;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\User;
use App\Services\inventory\StockTransferService;
use App\Support\ApiPresenter;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class RestockReviewService
{
    public function __construct(private readonly StockTransferService $stockTransferService) {}

    /** @return array<string, mixed> */
    public function comparison(int $lineId, int $days): array
    {
        $line = ProductRequest::query()
            ->with(['restockRequest.store', 'product'])
            ->where('type', 'restock')
            ->findOrFail($lineId);

        if (! $line->product || ! $line->restockRequest) {
            throw new HttpException(409, 'This restock line no longer has a comparable product.');
        }

        $stores = Store::query()
            ->orderBy('name')
            ->get()
            ->filter(fn (Store $store): bool => ApiPresenter::normalizeStoreStatus($store->status) === 'active')
            ->values();
        $storeIds = $stores->modelKeys();
        $balances = StoreStockBalance::query()
            ->where('product_id', $line->product_id)
            ->whereIn('store_id', $storeIds)
            ->get()
            ->keyBy('store_id');
        $pendingByStore = StockTransfer::query()
            ->where('product_id', $line->product_id)
            ->where('status', 'awaiting_sender')
            ->whereIn('from_store_id', $storeIds)
            ->selectRaw('from_store_id, SUM(quantity) as pending_quantity')
            ->groupBy('from_store_id')
            ->pluck('pending_quantity', 'from_store_id');
        $since = now()->subDays($days - 1)->startOfDay();
        $sales = $this->salesByStore($line->product_id, $storeIds, $since);

        $locations = $stores->map(function (Store $store) use ($balances, $pendingByStore, $sales, $line): array {
            /** @var StoreStockBalance|null $balance */
            $balance = $balances->get($store->id);
            $awaitingSender = (int) ($pendingByStore->get($store->id) ?? 0);
            $available = max(0, ($balance?->availableQuantity() ?? 0) - $awaitingSender);

            return [
                'id' => (int) $store->id,
                'name' => $store->name,
                'kind' => $store->kind,
                'quantity' => (int) ($balance?->quantity ?? 0),
                'reserved_quantity' => (int) ($balance?->reserved_quantity ?? 0),
                'awaiting_sender_quantity' => $awaitingSender,
                'available_quantity' => $available,
                'sales_quantity' => (int) ($sales->get($store->id) ?? 0),
                'is_requester' => (int) $store->id === (int) $line->store_id,
            ];
        });

        $recommendedId = $this->recommendedLocationId($locations);
        $locations = $locations
            ->map(fn (array $location): array => $location + ['is_recommended' => $location['id'] === $recommendedId])
            ->values()
            ->all();

        return [
            'line_id' => (int) $line->id,
            'product' => ['id' => (int) $line->product->id, 'name' => $line->product->name],
            'requester_store_id' => (int) $line->store_id,
            'days' => $days,
            'locations' => $locations,
        ];
    }

    /** @param array{source_store_id:int,quantity:int,idempotency_key:string} $data
     * @return array<string, mixed>
     */
    public function allocate(User $reviewer, int $lineId, array $data): array
    {
        return DB::transaction(function () use ($reviewer, $lineId, $data): array {
            $line = ProductRequest::query()
                ->where('type', 'restock')
                ->whereKey($lineId)
                ->lockForUpdate()
                ->firstOrFail();

            $existing = RestockRequestAllocation::query()
                ->with(['source', 'transfer'])
                ->where('product_request_id', $line->id)
                ->where('idempotency_key', $data['idempotency_key'])
                ->first();

            if ($existing) {
                if ($existing->source_store_id !== (int) $data['source_store_id'] || $existing->quantity !== (int) $data['quantity']) {
                    throw new HttpException(409, 'This restock allocation key was already used with different values.');
                }

                return $this->mapAllocation($existing, replayed: true);
            }

            if (! in_array($line->status, ['pending', 'partially_fulfilled', 'awaiting_purchase'], true)) {
                throw new HttpException(409, 'This restock line is no longer open for allocation.');
            }

            if ($line->quantity !== null) {
                $used = $line->restockAllocations()
                    ->with('transfer')
                    ->get()
                    ->sum(fn (RestockRequestAllocation $allocation): int => (int) $allocation->transfer->received_quantity + $allocation->transfer->outstandingQuantity());
                $remaining = max(0, (int) $line->quantity - $used);

                if ((int) $data['quantity'] > $remaining) {
                    throw ValidationException::withMessages([
                        'quantity' => 'The allocation exceeds the remaining requested quantity.',
                    ]);
                }
            }

            $transfer = $this->stockTransferService->createForAdmin($reviewer, [
                'from_store_id' => (int) $data['source_store_id'],
                'to_store_id' => (int) $line->store_id,
                'product_id' => (int) $line->product_id,
                'quantity' => (int) $data['quantity'],
            ]);

            $allocation = RestockRequestAllocation::query()->create([
                'product_request_id' => $line->id,
                'stock_transfer_id' => (int) $transfer['id'],
                'source_store_id' => (int) $data['source_store_id'],
                'created_by_user_id' => $reviewer->id,
                'quantity' => (int) $data['quantity'],
                'idempotency_key' => $data['idempotency_key'],
            ]);

            $this->recordEvent($line, $reviewer, 'transfer_created', $data['idempotency_key'], $allocation);
            $line->forceFill([
                'status' => 'partially_fulfilled',
                'decision' => 'allocate',
                'reviewer_id' => $reviewer->id,
                'reviewer_name' => $this->userName($reviewer),
            ])->save();

            return $this->mapAllocation($allocation->load(['source', 'transfer']), replayed: false);
        }, attempts: 5);
    }

    /** @return array<string, mixed> */
    public function transition(User $reviewer, int $lineId, string $action, string $idempotencyKey, ?string $reason = null): array
    {
        $reason = $reason === null || trim($reason) === '' ? null : trim($reason);

        return DB::transaction(function () use ($reviewer, $lineId, $action, $idempotencyKey, $reason): array {
            $line = ProductRequest::query()
                ->where('type', 'restock')
                ->whereKey($lineId)
                ->lockForUpdate()
                ->firstOrFail();
            $existing = RestockRequestEvent::query()
                ->where('product_request_id', $line->id)
                ->where('idempotency_key', $idempotencyKey)
                ->first();

            if ($existing) {
                if ($existing->action !== $action || $existing->reason !== $reason) {
                    throw new HttpException(409, 'This restock decision key was already used with different values.');
                }

                return $this->mapLineState($line, replayed: true);
            }

            $open = in_array($line->status, ['pending', 'partially_fulfilled', 'awaiting_purchase'], true);
            $decision = $action;
            $closedQuantity = null;

            if ($action === 'awaiting_purchase') {
                if (! in_array($line->status, ['pending', 'partially_fulfilled'], true)) {
                    throw new HttpException(409, 'This restock line cannot be marked as awaiting purchase.');
                }
                $status = 'awaiting_purchase';
            } elseif ($action === 'reopened') {
                if ($line->status !== 'awaiting_purchase') {
                    throw new HttpException(409, 'Only a restock line awaiting purchase can be reopened.');
                }
                $status = $line->restockAllocations()->exists() ? 'partially_fulfilled' : 'pending';
            } elseif ($action === 'completed') {
                if ($line->quantity !== null || ! $open) {
                    throw new HttpException(409, 'Only an open manager-estimate line can be completed explicitly.');
                }
                [$received, $outstanding] = $this->progress($line);
                if ($received < 1 || $outstanding > 0) {
                    throw new HttpException(409, 'Complete this line after its allocated transfers have been received.');
                }
                $status = 'fulfilled';
            } elseif ($action === 'closed') {
                if (! $open) {
                    throw new HttpException(409, 'This restock line is already closed.');
                }
                [$received, $outstanding] = $this->progress($line);
                if ($line->quantity !== null) {
                    $closedQuantity = max(0, (int) $line->quantity - $received - $outstanding);
                    if ($closedQuantity === 0) {
                        throw new HttpException(409, 'There is no unallocated remainder to close.');
                    }
                }
                $status = 'closed';
            } else {
                throw new HttpException(422, 'Unknown restock decision.');
            }

            $line->forceFill([
                'status' => $status,
                'decision' => $decision,
                'reviewer_id' => $reviewer->id,
                'reviewer_name' => $this->userName($reviewer),
                'restock_close_reason' => $action === 'closed' ? $reason : $line->restock_close_reason,
                'restock_closed_quantity' => $action === 'closed' ? $closedQuantity : $line->restock_closed_quantity,
            ])->save();
            $this->recordEvent($line, $reviewer, $action, $idempotencyKey, reason: $reason);

            return $this->mapLineState($line, replayed: false);
        }, attempts: 5);
    }

    /** @param array<int> $storeIds
     * @return Collection<int, int>
     */
    private function salesByStore(int $productId, array $storeIds, CarbonInterface $since): Collection
    {
        $posSales = InStoreSaleItem::query()
            ->join('in_store_sales', 'in_store_sales.id', '=', 'in_store_sale_items.in_store_sale_id')
            ->where('in_store_sale_items.product_id', $productId)
            ->whereIn('in_store_sales.store_id', $storeIds)
            ->where('in_store_sales.confirmed_at', '>=', $since)
            ->groupBy('in_store_sales.store_id')
            ->selectRaw('in_store_sales.store_id, SUM(in_store_sale_items.quantity) as quantity')
            ->pluck('quantity', 'store_id');

        $excludedStatuses = ApiPresenter::orderStatusAliases(['cart', 'cancelled', 'returned']);
        $onlineSales = OrderItemAllocation::query()
            ->join('product_carts', 'product_carts.id', '=', 'order_item_allocations.product_cart_id')
            ->join('carts', 'carts.id', '=', 'product_carts.cart_id')
            ->where('product_carts.product_id', $productId)
            ->whereIn('order_item_allocations.store_id', $storeIds)
            ->where('order_item_allocations.fulfillment_status', 'received')
            ->whereNotIn('carts.status', $excludedStatuses)
            ->whereRaw('COALESCE(carts.placed_at, carts.created_at) >= ?', [$since])
            ->groupBy('order_item_allocations.store_id')
            ->selectRaw('order_item_allocations.store_id, SUM(order_item_allocations.quantity) as quantity')
            ->pluck('quantity', 'store_id');

        foreach ($onlineSales as $storeId => $quantity) {
            $posSales[$storeId] = (int) ($posSales->get($storeId) ?? 0) + (int) $quantity;
        }

        return $posSales->map(fn (mixed $quantity): int => (int) $quantity);
    }

    /** @param Collection<int, array<string, mixed>> $locations */
    private function recommendedLocationId(Collection $locations): ?int
    {
        return $locations
            ->reject(fn (array $location): bool => $location['is_requester'] || $location['available_quantity'] <= 0)
            ->sortByDesc(fn (array $location): int => $location['available_quantity'] * 3 - $location['sales_quantity'])
            ->first()['id'] ?? null;
    }

    /** @return array<string, mixed> */
    private function mapAllocation(RestockRequestAllocation $allocation, bool $replayed): array
    {
        $allocation->loadMissing(['source', 'transfer']);

        return [
            'id' => (int) $allocation->id,
            'quantity' => (int) $allocation->quantity,
            'source' => ['id' => (int) $allocation->source_store_id, 'name' => $allocation->source->name],
            'transfer' => [
                'id' => (int) $allocation->transfer->id,
                'reference' => $allocation->transfer->reference(),
                'status' => $allocation->transfer->status,
                'quantity' => (int) $allocation->transfer->quantity,
                'received_quantity' => (int) $allocation->transfer->received_quantity,
                'outstanding_quantity' => $allocation->transfer->outstandingQuantity(),
            ],
            'replayed' => $replayed,
        ];
    }

    /** @return array{0:int,1:int} */
    private function progress(ProductRequest $line): array
    {
        $allocations = $line->restockAllocations()->with('transfer')->get();

        return [
            $allocations->sum(fn (RestockRequestAllocation $allocation): int => (int) $allocation->transfer->received_quantity),
            $allocations->sum(fn (RestockRequestAllocation $allocation): int => $allocation->transfer->outstandingQuantity()),
        ];
    }

    /** @return array<string, mixed> */
    private function mapLineState(ProductRequest $line, bool $replayed): array
    {
        return [
            'id' => (int) $line->id,
            'status' => $line->status,
            'close_reason' => $line->restock_close_reason,
            'closed_quantity' => $line->restock_closed_quantity === null ? null : (int) $line->restock_closed_quantity,
            'replayed' => $replayed,
        ];
    }

    private function recordEvent(
        ProductRequest $line,
        User $actor,
        string $action,
        string $idempotencyKey,
        ?RestockRequestAllocation $allocation = null,
        ?string $reason = null,
    ): RestockRequestEvent {
        return RestockRequestEvent::query()->create([
            'product_request_id' => $line->id,
            'actor_user_id' => $actor->id,
            'allocation_id' => $allocation?->id,
            'actor_name' => $this->userName($actor),
            'action' => $action,
            'reason' => $reason,
            'idempotency_key' => $idempotencyKey,
        ]);
    }

    private function userName(User $user): string
    {
        return trim($user->first_name.' '.$user->last_name);
    }
}
