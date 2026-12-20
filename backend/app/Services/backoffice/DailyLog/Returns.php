<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\CustomerReturnVisit;
use App\Models\InStoreSaleReturn;
use App\Models\TreasuryMovement;
use App\Support\ApiPresenter;

final class Returns
{
    public function entries(DailyLogScope $scope): array
    {
        $rows = [];
        $visits = $scope->atStore(CustomerReturnVisit::query(), 'confirmed_at')->where('status', 'confirmed')
            ->with(['items.productCart.product', 'order', 'confirmedBy'])->get();
        foreach ($visits as $visit) {
            $accepted = $visit->items->whereIn('decision', ['accepted_sellable', 'accepted_damaged']);
            if ($accepted->isEmpty()) {
                continue;
            }
            $rows[] = [
                'id' => 'online_return:'.$visit->id, 'type' => 'online_return', 'store_id' => $visit->store_id,
                'occurred_at' => $visit->confirmed_at->toIso8601String(),
                'reference' => 'RET-'.$visit->id, 'order_number' => ApiPresenter::orderNumber($visit->order),
                'amount' => $visit->actual_paid,
                'actor' => ApiPresenter::fullName($visit->confirmedBy?->first_name, $visit->confirmedBy?->last_name),
                'lines' => $accepted->groupBy('product_cart_id')->map(function ($units) {
                    $item = $units->first();

                    return [
                        'name' => $item->product_snapshot['name'] ?? $item->productCart?->product?->name,
                        'quantity' => $units->count(),
                    ];
                })->values()->all(),
            ];
        }

        $refunds = $scope->atStore(TreasuryMovement::query(), 'posted_at')
            ->where('movement_type', 'pos_return_refund')->with('recordedBy')->get();
        $receipts = InStoreSaleReturn::with(['sale:id,store_id', 'items.saleItem'])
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
                'lines' => $receipt?->items->whereIn('outcome', ['sellable', 'damaged'])
                    ->whereStrict('saleItem.in_store_sale_id', $receipt->in_store_sale_id)
                    ->groupBy('sale_item_id')->map(fn ($units) => [
                        'name' => $units->first()->saleItem->product_name, 'quantity' => $units->count(),
                    ])->values()->all() ?? [],
            ];
        }

        return $rows;
    }
}
