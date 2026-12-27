<?php

namespace App\Services\backoffice;

use App\Http\Resources\Stores\ReceiptStoreResource;
use App\Models\CustomerReturnUnitAcceptance;
use App\Models\InStoreSaleItem;
use App\Models\InStoreSaleReturn;
use App\Models\OrderItemAllocation;
use App\Models\OrderRefusalUnit;
use App\Models\ProductRequest;
use App\Models\StockTransferEvent;
use App\Models\Store;
use App\Models\TreasuryMovement;
use App\Services\backoffice\DailyLog\Totals;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;

class DailyStockLogService
{
    public function __construct(private readonly DailyLog\DailyActivity $activity) {}

    /**
     * Return stock movements and daily activity for the manager's location.
     *
     * @return array{date: string, timezone: string, store: array{id: int, name: string, address: ?string, english_address: string, phone: ?string, system_key: ?string}, movements: array<int, array<string, mixed>>, entries: array<int, array<string, mixed>>, totals: array<string, mixed>}
     */
    public function forStore(Store $store, ?string $date = null): array
    {
        $day = $this->resolveDay($date);
        $entries = $this->activity->entries($day, $store);

        return [
            'date' => $day->date(),
            'timezone' => BusinessDay::timezone(),
            'store' => $this->place($store),
            'movements' => $this->collectMovements($day, [$store->id]),
            'entries' => $entries,
            'totals' => Totals::of($entries),
        ];
    }

    /**
     * Return stock movements and daily activity across all locations or for one location.
     *
     * @return array{date: string, timezone: string, selected_store_id: ?int, stores: array<int, array{id: int, name: string, address: ?string, english_address: string, phone: ?string, system_key: ?string}>, movements: array<int, array<string, mixed>>, entries: array<int, array<string, mixed>>, totals: array<string, mixed>}
     */
    public function forAdmin(?int $storeId = null, ?string $date = null): array
    {
        $day = $this->resolveDay($date);
        $stores = Store::query()
            ->orderBy('id')
            ->get();

        $storeIds = $storeId !== null ? [$storeId] : null;
        $entries = $this->activity->entries($day, $storeId === null ? null : $stores->findOrFail($storeId));

        return [
            'date' => $day->date(),
            'timezone' => BusinessDay::timezone(),
            'selected_store_id' => $storeId,
            'stores' => $stores->map(fn (Store $store): array => $this->place($store))->values()->all(),
            'movements' => $this->collectMovements($day, $storeIds),
            'entries' => $entries,
            'totals' => Totals::of($entries),
        ];
    }

    /**
     * A place of the log, with what the receipt of a sale prints of it.
     *
     * @return array{id: int, name: string, address: ?string, english_address: string, phone: ?string, system_key: ?string}
     */
    private function place(Store $store): array
    {
        return [...ReceiptStoreResource::make($store)->resolve(), 'system_key' => $store->system_key];
    }

    private function resolveDay(?string $date): BusinessDay
    {
        return $date === null ? BusinessDay::today() : BusinessDay::fromDate($date);
    }

    /**
     * @param  array<int, int>|null  $storeIds
     * @return array<int, array<string, mixed>>
     *
     * @scramble-return list<array{
     *     id: string, occurred_at: string|null, type: string, direction: 'in'|'out', quantity_delta: int|null, product_id: int|null,
     *     product_name: string, store_id: int|null, store_name: string|null, actor: string, reference: string|null,
     *     image_urls?: list<string>, counterparty?: array{name: string, system_key: string|null}|null,
     * }>
     */
    private function collectMovements(BusinessDay $day, ?array $storeIds): array
    {
        $start = $day->startUtc();
        $end = $day->endUtc();
        $rows = collect();

        // 1. Confirmed in-store POS sales (stock out)
        $posItems = InStoreSaleItem::query()
            ->with(['sale.store', 'sale.confirmedBy', 'product'])
            ->whereHas('sale', function ($query) use ($start, $end, $storeIds): void {
                $query->where('confirmed_at', '>=', $start)->where('confirmed_at', '<', $end);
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
                'reference' => $sale->invoiceNumber(),
            ]);
        }

        // 2. Counted stock transfer receipts (physical stock moves at each receipt event, per ADR 0005). The missing pieces of
        // an online order left their place with the order, which the fifth part counts. So their follow-up has only what comes
        // back: into the online store's stock, or found at the place (ADR 0064).
        $receiptEvents = StockTransferEvent::query()
            ->with(['transfer.fromStore:id,name,system_key', 'transfer.toStore:id,name,system_key',
                'transfer.product.productImages', 'actor:id,first_name,last_name'])
            ->where(fn ($query) => $query->where('event_type', 'receipt')
                ->orWhere(fn ($found) => $found->where('event_type', 'found_released')->whereHas('transfer.orderPiece')))
            ->where('quantity', '>', 0)
            ->where('created_at', '>=', $start)
            ->where('created_at', '<', $end)
            ->whereHas('transfer', function ($query) use ($storeIds): void {
                if ($storeIds !== null) {
                    $query->where(function ($storeQuery) use ($storeIds): void {
                        $storeQuery->whereIn('from_store_id', $storeIds)
                            ->orWhereIn('to_store_id', $storeIds);
                    });
                }
            })
            ->get();

        foreach ($receiptEvents as $event) {
            $transfer = $event->transfer;
            if (! $transfer) {
                continue;
            }

            $quantity = (int) $event->quantity;
            $occurredAt = $event->created_at?->toIso8601String();
            // Match the transfer reference even after the shared product card is renamed.
            $productName = $transfer->product_name;
            $imageUrls = $transfer->product?->images ?? [];
            $actorName = $event->actor
                ? ApiPresenter::fullName($event->actor->first_name, $event->actor->last_name)
                : '';
            $reference = $transfer->reference();

            $found = $event->event_type === 'found_released';
            [$backAt, $backFrom] = $found ? [$transfer->fromStore, $transfer->toStore] : [$transfer->toStore, $transfer->fromStore];

            if ($transfer->order_item_allocation_id === null && ($storeIds === null || in_array($transfer->from_store_id, $storeIds, true))) {
                $rows->push([
                    'id' => 'transfer-out-'.$event->id,
                    'counterparty' => $transfer->toStore?->only(['name', 'system_key']),
                    'occurred_at' => $occurredAt,
                    'type' => 'transfer_out',
                    'direction' => 'out',
                    'quantity_delta' => -1 * $quantity,
                    'product_id' => $transfer->product_id,
                    'product_name' => $productName,
                    'image_urls' => $imageUrls,
                    'store_id' => $transfer->from_store_id,
                    'store_name' => $transfer->fromStore?->name ?? '',
                    'actor' => $actorName,
                    'reference' => $reference,
                ]);
            }

            if ($storeIds === null || in_array($backAt->id, $storeIds, true)) {
                $rows->push([
                    'id' => 'transfer-in-'.$event->id,
                    'counterparty' => $backFrom->only(['name', 'system_key']),
                    'occurred_at' => $occurredAt,
                    'type' => 'transfer_in',
                    'direction' => 'in',
                    'quantity_delta' => $quantity,
                    'product_id' => $transfer->product_id,
                    'product_name' => $productName,
                    'image_urls' => $imageUrls,
                    'store_id' => $backAt->id,
                    'store_name' => $backAt->name,
                    'actor' => $actorName,
                    'reference' => $reference,
                ]);
            }
        }

        // 3. Approved stock intake (approved/linked additions with quantity > 0). Card changes
        // may carry a quantity but add no stock, and restock lines arrive as transfer receipts.
        $approvedRequests = ProductRequest::query()
            ->with(['store', 'resolvedProduct.productImages', 'reviewer'])
            ->where('type', 'addition')
            ->whereIn('status', ['approved', 'linked'])
            ->where('quantity', '>', 0)
            ->where('reviewed_at', '>=', $start)->where('reviewed_at', '<', $end)
            ->when($storeIds !== null, fn ($query) => $query->whereIn('store_id', $storeIds))
            ->get();

        foreach ($approvedRequests as $request) {
            $rows->push([
                'id' => 'intake-'.$request->id,
                'occurred_at' => $request->reviewed_at?->toIso8601String(),
                'type' => 'stock_intake',
                'direction' => 'in',
                'quantity_delta' => (int) $request->quantity,
                // The decision names the card the stock went to; a new-card or linked request has no product_id.
                'product_id' => $request->resolved_product_id,
                'product_name' => $request->resolvedProduct?->name ?? '',
                'image_urls' => $request->resolvedProduct?->images ?? [],
                'store_id' => $request->store_id,
                'store_name' => $request->store?->name ?? '',
                'actor' => $request->reviewer_name
                    ?? ApiPresenter::fullName($request->reviewer?->first_name, $request->reviewer?->last_name),
                'reference' => $request->request_number,
            ]);
        }

        // 4. Confirmed sellable customer return restocks
        $returnAcceptances = CustomerReturnUnitAcceptance::query()
            ->with(['store', 'productCart.product', 'visitItem.visit'])
            ->where('decision', 'accepted_sellable')
            ->where('accepted_at', '>=', $start)->where('accepted_at', '<', $end)
            ->when($storeIds !== null, fn ($query) => $query->whereIn('store_id', $storeIds))
            ->get();

        foreach ($returnAcceptances as $acceptance) {
            $rows->push([
                'id' => 'return-'.$acceptance->id,
                'occurred_at' => $acceptance->accepted_at?->toIso8601String(),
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
            ->where('created_at', '>=', $start)->where('created_at', '<', $end)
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

        // 6. Intact units of a received refused parcel (#302), at the location that received it
        $refusalRestocks = OrderRefusalUnit::query()
            ->with(['refusal.destinationStore', 'refusal.cart', 'productCart.product'])
            ->where('condition', 'intact')
            ->whereHas('refusal', fn ($query) => $query
                ->where('received_at', '>=', $start)->where('received_at', '<', $end)
                ->when($storeIds !== null, fn ($query) => $query->whereIn('destination_store_id', $storeIds)))
            ->get();

        foreach ($refusalRestocks as $unit) {
            $rows->push([
                'id' => 'refusal-'.$unit->id,
                'occurred_at' => $unit->refusal?->received_at?->toIso8601String(),
                'type' => 'refusal_restock',
                'direction' => 'in',
                'quantity_delta' => 1,
                'product_id' => $unit->productCart?->product_id,
                'product_name' => $unit->productCart?->product?->name ?? '',
                'store_id' => $unit->refusal?->destination_store_id,
                'store_name' => $unit->refusal?->destinationStore?->name ?? '',
                'actor' => '',
                'reference' => $unit->refusal?->cart ? ApiPresenter::orderNumber($unit->refusal->cart) : '',
            ]);
        }

        $returns = InStoreSaleReturn::with(['sale.store', 'items.saleItem'])
            ->where('status', 'confirmed')->where('confirmed_at', '>=', $start)->where('confirmed_at', '<', $end)
            ->when($storeIds !== null, fn ($query) => $query->whereIn('store_id', $storeIds))->get();
        foreach ($returns as $return) {
            foreach ($return->items->where('outcome', 'sellable') as $item) {
                $rows->push([
                    'id' => 'pos-restock-'.$item->id, 'occurred_at' => $return->confirmed_at->toIso8601String(),
                    'type' => 'pos_return_restock', 'direction' => 'in', 'quantity_delta' => 1,
                    'product_id' => $item->saleItem->product_id, 'product_name' => $item->saleItem->product_name,
                    'store_id' => $return->store_id, 'store_name' => $return->sale->store->name,
                    'actor' => '', 'reference' => $return->sale->invoiceNumber(),
                ]);
            }
        }

        // Payouts follow the ledger day and site independently of unit count.
        $refunds = TreasuryMovement::with(['store', 'recordedBy'])->where('movement_type', 'pos_return_refund')
            ->where('posted_at', '>=', $start)->where('posted_at', '<', $end)
            ->when($storeIds !== null, fn ($query) => $query->whereIn('store_id', $storeIds))->get();
        $invoices = InStoreSaleReturn::invoicesForRefunds($refunds);
        foreach ($refunds as $movement) {
            $invoice = $invoices->get($movement->id) ?? 'POS-RET-'.$movement->source_id;
            $rows->push([
                'id' => 'pos-refund-'.$movement->id, 'occurred_at' => $movement->posted_at->toIso8601String(),
                'type' => 'pos_return_refund', 'direction' => 'out', 'quantity_delta' => null,
                'product_id' => null, 'product_name' => '', 'store_id' => $movement->store_id, 'store_name' => $movement->store?->name,
                'actor' => ApiPresenter::fullName($movement->recordedBy?->first_name, $movement->recordedBy?->last_name),
                'reference' => $invoice.' · −$'.ltrim($movement->signed_amount, '-'),
            ]);
        }

        return $rows
            ->sortBy([['occurred_at', 'desc'], ['id', 'asc']], SORT_NATURAL)
            ->values()
            ->all();
    }
}
