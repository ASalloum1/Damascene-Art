<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\CustomerReturnVisit;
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
                'reference' => 'RET-'.$visit->id, 'order_number' => $visit->order?->order_number,
                'amount' => $visit->actual_paid,
                'actor' => ApiPresenter::fullName($visit->confirmedBy?->first_name, $visit->confirmedBy?->last_name),
                'lines' => $accepted->map(fn ($item) => [
                    'name' => $item->product_snapshot['name'] ?? $item->productCart?->product?->name, 'quantity' => 1,
                ])->values()->all(),
            ];
        }
        foreach ($scope->atStore(TreasuryMovement::query(), 'posted_at')->where('movement_type', 'pos_return_refund')->get() as $refund) {
            $rows[] = [
                'id' => 'pos_return:'.$refund->id, 'type' => 'pos_return', 'store_id' => $refund->store_id,
                'occurred_at' => $refund->posted_at->toIso8601String(),
                'reference' => 'POS-RET-'.$refund->source_id, 'amount' => ltrim($refund->signed_amount, '-'),
            ];
        }

        return $rows;
    }
}
