<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\CustomerReturnVisit;
use App\Models\InStoreSaleReturn;
use App\Models\OrderRefusal;
use App\Models\TreasuryMovement;
use App\Support\ApiPresenter;

final class Returns
{
    public function entries(DailyLogScope $scope): array
    {
        return [
            ...$this->onlineVisits($scope),
            ...$this->posRefunds($scope),
            ...$this->refusedParcels($scope),
        ];
    }

    /**
     * @scramble-return list<array{
     *     id: string, type: 'online_return', store_id: int, occurred_at: string, reference: string, order_number: string, order_id: int, amount: string,
     *     actor: string, lines: list<array{name: string|null, quantity: int, image_urls: list<string>}>,
     * }>
     */
    private function onlineVisits(DailyLogScope $scope): array
    {
        $rows = [];
        $visits = $scope->atStore(CustomerReturnVisit::query(), 'confirmed_at')->where('status', 'confirmed')
            ->with(['items.productCart.product.productImages', 'order', 'confirmedBy'])->get();
        foreach ($visits as $visit) {
            $accepted = $visit->items->whereIn('decision', ['accepted_sellable', 'accepted_damaged']);
            if ($accepted->isEmpty()) {
                continue;
            }
            $rows[] = [
                'id' => 'online_return:'.$visit->id, 'type' => 'online_return', 'store_id' => $visit->store_id,
                'occurred_at' => $visit->confirmed_at->toIso8601String(),
                'reference' => 'RET-'.$visit->id, 'order_number' => ApiPresenter::orderNumber($visit->order),
                'order_id' => $visit->cart_id,
                'amount' => $visit->actual_paid,
                'actor' => ApiPresenter::fullName($visit->confirmedBy?->first_name, $visit->confirmedBy?->last_name),
                'lines' => $accepted->groupBy('product_cart_id')->map(function ($units) {
                    $item = $units->first();

                    return [
                        'name' => $item->product_snapshot['name'] ?? $item->productCart?->product?->name,
                        'quantity' => $units->count(),
                        'image_urls' => $item->productCart?->product?->images ?? [],
                    ];
                })->values()->all(),
            ];
        }

        return $rows;
    }

    /**
     * @scramble-return list<array{
     *     id: string, type: 'pos_return', store_id: int, occurred_at: string, reference: string, amount: string, actor: string,
     *     invoice_number: string|null, lines: list<array{name: string|null, quantity: int, image_urls: list<string>}>,
     * }>
     */
    private function posRefunds(DailyLogScope $scope): array
    {
        $rows = [];
        $refunds = $scope->atStore(TreasuryMovement::query(), 'posted_at')
            ->where('movement_type', 'pos_return_refund')->with('recordedBy')->get();
        $receipts = InStoreSaleReturn::with(['sale:id,store_id', 'items.saleItem.product.productImages'])
            ->where('status', 'confirmed')
            ->whereIn('id', $refunds->where('source_type', 'in_store_sale_return')->pluck('source_id'))
            ->get()->keyBy('id');
        foreach ($refunds as $refund) {
            // Keep the payout even when its source cannot safely identify a local invoice.
            $receipt = $refund->source_type === 'in_store_sale_return' ? $receipts->get($refund->source_id) : null;
            if ($receipt?->store_id !== $refund->store_id || $receipt?->sale?->store_id !== $refund->store_id) {
                $receipt = null;
            }
            $rows[] = [
                'id' => 'pos_return:'.$refund->id, 'type' => 'pos_return', 'store_id' => $refund->store_id,
                'occurred_at' => $refund->posted_at->toIso8601String(),
                'reference' => 'POS-RET-'.$refund->source_id, 'amount' => ltrim($refund->signed_amount, '-'),
                'actor' => ApiPresenter::fullName($refund->recordedBy?->first_name, $refund->recordedBy?->last_name),
                'invoice_number' => $receipt?->sale->invoiceNumber(),
                'lines' => $receipt ? $this->posLines($receipt) : [],
            ];
        }

        // Look across all days and stores so a later or relocated payout never gets a second receipt row.
        $unpaid = $scope->atStore(InStoreSaleReturn::query(), 'confirmed_at')
            ->where('status', 'confirmed')
            ->whereNotIn('id', TreasuryMovement::select('source_id')
                ->where('source_type', 'in_store_sale_return')->where('movement_type', 'pos_return_refund'))
            ->with(['sale:id,store_id', 'items.saleItem.product.productImages', 'confirmedBy'])->get();
        foreach ($unpaid as $receipt) {
            if ($receipt->sale?->store_id !== $receipt->store_id || ! ($lines = $this->posLines($receipt))) {
                continue;
            }
            $rows[] = [
                'id' => 'pos_return_receipt:'.$receipt->id, 'type' => 'pos_return', 'store_id' => $receipt->store_id,
                'occurred_at' => $receipt->confirmed_at->toIso8601String(), 'reference' => 'POS-RET-'.$receipt->id,
                'amount' => '0.00',
                'actor' => ApiPresenter::fullName($receipt->confirmedBy?->first_name, $receipt->confirmedBy?->last_name),
                'invoice_number' => $receipt->sale->invoiceNumber(), 'lines' => $lines,
            ];
        }

        return $rows;
    }

    private function posLines(InStoreSaleReturn $receipt): array
    {
        return $receipt->items->whereIn('outcome', ['sellable', 'damaged'])
            ->whereStrict('saleItem.in_store_sale_id', $receipt->in_store_sale_id)
            ->groupBy('sale_item_id')->map(fn ($units) => [
                'name' => $units->first()->saleItem->product_name, 'quantity' => $units->count(),
                'image_urls' => $units->first()->saleItem->product?->images ?? [],
            ])->values()->all();
    }

    /**
     * @scramble-return list<array{
     *     id: string, type: 'refused_parcel', store_id: int, occurred_at: string, reference: string, order_id: int,
     *     courier_paid: string|null, courier_paid_max: string, actor: string,
     *     lines: list<array{name: string|null, quantity: int, condition: string, image_urls: list<string>}>,
     * }>
     */
    private function refusedParcels(DailyLogScope $scope): array
    {
        $parcels = OrderRefusal::with(['cart', 'receivedBy', 'units.productCart.product.productImages', 'courierExpense:id,cart_id,store_id,amount'])
            ->where('received_at', '>=', $scope->day->startUtc())
            ->where('received_at', '<', $scope->day->endUtc())
            ->when($scope->store, fn ($query, $store) => $query->where('destination_store_id', $store->id))
            ->get();

        $rows = [];
        foreach ($parcels as $parcel) {
            $rows[] = [
                'id' => 'refused_parcel:'.$parcel->id, 'type' => 'refused_parcel',
                'store_id' => $parcel->destination_store_id, 'occurred_at' => $parcel->received_at->toIso8601String(),
                'reference' => ApiPresenter::orderNumber($parcel->cart), 'order_id' => $parcel->cart_id,
                'courier_paid' => $parcel->courierPaid(),
                'courier_paid_max' => OrderRefusal::COURIER_PAID_MAX,
                'actor' => ApiPresenter::fullName($parcel->receivedBy?->first_name, $parcel->receivedBy?->last_name),
                'lines' => $parcel->units->groupBy(fn ($unit) => $unit->product_cart_id.':'.$unit->condition)
                    ->map(function ($units) {
                        $unit = $units->first();
                        $line = $unit->productCart;

                        return [
                            'name' => $line->product_snapshot['name'] ?? $line->product?->name,
                            'quantity' => $units->count(), 'condition' => $unit->condition,
                            'image_urls' => $line?->product?->images ?? [],
                        ];
                    })->values()->all(),
            ];
        }

        return $rows;
    }
}
