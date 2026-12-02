<?php

namespace App\Services\backoffice;

use App\Models\CustomerReturnUnitAcceptance;
use App\Models\InStoreSaleItem;
use App\Models\OrderItemAllocation;
use App\Models\ProductRequest;
use App\Models\StockTransfer;
use App\Models\Store;
use App\Support\ApiPresenter;
use Illuminate\Support\Carbon;

class DailyStockLogService
{
    /**
     * Return actual stock-changing movements for a single store (branch or online store).
     *
     * @return array{date: string, store: array{id: int, name: string, system_key: ?string}, movements: array<int, array<string, mixed>>}
     */
    public function forStore(Store $store, ?string $date = null): array
    {
        $day = $this->resolveDay($date);

        return [
            'date' => $day->toDateString(),
            'store' => [
                'id' => $store->id,
                'name' => $store->name,
                'system_key' => $store->system_key,
            ],
            'movements' => $this->collectMovements($day, [$store->id]),
        ];
    }

    /**
     * Return actual stock-changing movements across all locations or filtered to one store/warehouse.
     *
     * @return array{date: string, selected_store_id: ?int, stores: array<int, array{id: int, name: string, system_key: ?string}>, movements: array<int, array<string, mixed>>}
     */
    public function forAdmin(?int $storeId = null, ?string $date = null): array
    {
        $day = $this->resolveDay($date);
        $stores = Store::query()
            ->orderBy('id')
            ->get(['id', 'name', 'system_key']);

        $storeIds = $storeId !== null ? [$storeId] : null;

        return [
            'date' => $day->toDateString(),
            'selected_store_id' => $storeId,
            'stores' => $stores->map(fn (Store $store): array => [
                'id' => $store->id,
                'name' => $store->name,
                'system_key' => $store->system_key,
            ])->values()->all(),
            'movements' => $this->collectMovements($day, $storeIds),
        ];
    }

    private function resolveDay(?string $date): Carbon
    {
        if ($date !== null && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) === 1) {
            return Carbon::createFromFormat('Y-m-d', $date)->startOfDay();
        }

        return now()->startOfDay();
    }

    /**
     * @param  array<int, int>|null  $storeIds
     * @return array<int, array<string, mixed>>
     */
    private function collectMovements(Carbon $day, ?array $storeIds): array
    {
        $start = $day->copy()->startOfDay();
        $end = $day->copy()->endOfDay();
        $rows = collect();

        // 1. Confirmed in-store POS sales (stock out)
        $posItems = InStoreSaleItem::query()
            ->with(['sale.store', 'sale.confirmedBy', 'product'])
            ->whereHas('sale', function ($query) use ($start, $end, $storeIds): void {
                $query->whereBetween('confirmed_at', [$start, $end]);
                if ($storeIds !== null) {
                    $query->whereIn('store_id', $storeIds);
                }
            })
            ->get();

        foreach ($posItems as $item) {
            $sale = $item->sale;
            if (! $sale) {
                continue;
            }
            $rows->push([
                'id' => 'pos-'.$item->id,
                'occurred_at' => $sale->confirmed_at?->toIso8601String(),
                'type' => 'pos_sale',
                'direction' => 'out',
                'quantity_delta' => -1 * (int) $item->quantity,
                'product_id' => $item->product_id,
                'product_name' => $item->product?->name ?? $item->product_name ?? '',
                'store_id' => $sale->store_id,
                'store_name' => $sale->store?->name ?? '',
                'actor' => $sale->confirmedBy
                    ? ApiPresenter::fullName($sale->confirmedBy->first_name, $sale->confirmedBy->last_name)
                    : '',
                'reference' => $sale->sale_number ?? ('POS-'.$sale->id),
            ]);
        }

        // 2. Confirmed stock transfers shipped (out) and received (in)
        $shippedTransfers = StockTransfer::query()
            ->with(['product', 'fromStore', 'toStore', 'shipper'])
            ->whereNotNull('shipped_at')
            ->whereBetween('shipped_at', [$start, $end])
            ->when($storeIds !== null, fn ($query) => $query->whereIn('from_store_id', $storeIds))
            ->get();

        foreach ($shippedTransfers as $transfer) {
            $rows->push([
                'id' => 'transfer-out-'.$transfer->id,
                'occurred_at' => $transfer->shipped_at?->toIso8601String(),
                'type' => 'transfer_out',
                'direction' => 'out',
                'quantity_delta' => -1 * (int) $transfer->quantity,
                'product_id' => $transfer->product_id,
                'product_name' => $transfer->product?->name ?? $transfer->product_name ?? '',
                'store_id' => $transfer->from_store_id,
                'store_name' => $transfer->fromStore?->name ?? '',
                'actor' => $transfer->shipper
                    ? ApiPresenter::fullName($transfer->shipper->first_name, $transfer->shipper->last_name)
                    : '',
                'reference' => $transfer->reference(),
            ]);
        }

        $receivedTransfers = StockTransfer::query()
            ->with(['product', 'fromStore', 'toStore', 'creator'])
            ->whereNotNull('completed_at')
            ->where('received_quantity', '>', 0)
            ->whereBetween('completed_at', [$start, $end])
            ->when($storeIds !== null, fn ($query) => $query->whereIn('to_store_id', $storeIds))
            ->get();

        foreach ($receivedTransfers as $transfer) {
            $rows->push([
                'id' => 'transfer-in-'.$transfer->id,
                'occurred_at' => $transfer->completed_at?->toIso8601String(),
                'type' => 'transfer_in',
                'direction' => 'in',
                'quantity_delta' => (int) $transfer->received_quantity,
                'product_id' => $transfer->product_id,
                'product_name' => $transfer->product?->name ?? $transfer->product_name ?? '',
                'store_id' => $transfer->to_store_id,
                'store_name' => $transfer->toStore?->name ?? '',
                'actor' => $transfer->creator
                    ? ApiPresenter::fullName($transfer->creator->first_name, $transfer->creator->last_name)
                    : '',
                'reference' => $transfer->reference(),
            ]);
        }

        // 3. Approved stock intake product requests (only approved/linked with quantity > 0, never pending)
        $approvedRequests = ProductRequest::query()
            ->with(['store', 'product', 'reviewer'])
            ->whereIn('status', ['approved', 'linked'])
            ->where('quantity', '>', 0)
            ->whereNotNull('reviewed_at')
            ->whereBetween('reviewed_at', [$start, $end])
            ->when($storeIds !== null, fn ($query) => $query->whereIn('store_id', $storeIds))
            ->get();

        foreach ($approvedRequests as $request) {
            $rows->push([
                'id' => 'intake-'.$request->id,
                'occurred_at' => $request->reviewed_at?->toIso8601String(),
                'type' => 'stock_intake',
                'direction' => 'in',
                'quantity_delta' => (int) $request->quantity,
                'product_id' => $request->product_id,
                'product_name' => $request->product?->name ?? $request->name ?? '',
                'store_id' => $request->store_id,
                'store_name' => $request->store?->name ?? '',
                'actor' => $request->reviewer
                    ? ApiPresenter::fullName($request->reviewer->first_name, $request->reviewer->last_name)
                    : '',
                'reference' => $request->request_number,
            ]);
        }

        // 4. Confirmed sellable customer return restocks
        $returnAcceptances = CustomerReturnUnitAcceptance::query()
            ->with(['store', 'productCart.product', 'visitItem.visit'])
            ->where('condition', 'sellable')
            ->whereBetween('created_at', [$start, $end])
            ->when($storeIds !== null, fn ($query) => $query->whereIn('store_id', $storeIds))
            ->get();

        foreach ($returnAcceptances as $acceptance) {
            $rows->push([
                'id' => 'return-'.$acceptance->id,
                'occurred_at' => $acceptance->created_at?->toIso8601String(),
                'type' => 'return_restock',
                'direction' => 'in',
                'quantity_delta' => 1,
                'product_id' => $acceptance->productCart?->product_id,
                'product_name' => $acceptance->productCart?->product?->name ?? '',
                'store_id' => $acceptance->store_id,
                'store_name' => $acceptance->store?->name ?? '',
                'actor' => '',
                'reference' => 'RET-'.$acceptance->id,
            ]);
        }

        // 5. Confirmed online order allocations (stock out from source store)
        $allocations = OrderItemAllocation::query()
            ->with(['store', 'productCart.product', 'productCart.cart'])
            ->whereNotIn('fulfillment_status', ['cancelled', 'cancelled_restocked'])
            ->whereBetween('created_at', [$start, $end])
            ->when($storeIds !== null, fn ($query) => $query->whereIn('store_id', $storeIds))
            ->get();

        foreach ($allocations as $allocation) {
            $rows->push([
                'id' => 'alloc-'.$allocation->id,
                'occurred_at' => $allocation->created_at?->toIso8601String(),
                'type' => 'online_order',
                'direction' => 'out',
                'quantity_delta' => -1 * (int) $allocation->quantity,
                'product_id' => $allocation->productCart?->product_id,
                'product_name' => $allocation->productCart?->product?->name ?? '',
                'store_id' => $allocation->store_id,
                'store_name' => $allocation->store?->name ?? '',
                'actor' => '',
                'reference' => $allocation->productCart?->cart?->order_number ?? ('ORD-'.$allocation->id),
            ]);
        }

        return $rows
            ->sortByDesc('occurred_at')
            ->values()
            ->all();
    }
}
