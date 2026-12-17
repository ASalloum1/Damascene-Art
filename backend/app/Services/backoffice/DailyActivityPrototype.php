<?php

namespace App\Services\backoffice;

use App\Models\Cart;
use App\Models\CustomerReturnVisit;
use App\Models\InStoreSale;
use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\StoreExpense;
use App\Models\TreasuryMovement;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use Illuminate\Database\Eloquent\Builder;

class DailyActivityPrototype
{
    /** Use the portal's resolved location. A null scope is reserved for the admin's combined view. */
    public function entries(BusinessDay $day, ?Store $store): array
    {
        $start = $day->startUtc();
        $end = $day->endUtc();
        $scope = static fn (Builder $query, string $time) => $query
            ->when($store, fn ($q) => $q->where('store_id', $store->id))
            ->where($time, '>=', $start)->where($time, '<', $end);
        $rows = [];
        foreach ($scope(InStoreSale::query(), 'confirmed_at')->with(['items', 'confirmedBy'])->get() as $sale) {
            $rows[] = [
                'type' => 'pos_sale', 'store_id' => $sale->store_id,
                'occurred_at' => $sale->confirmed_at->toIso8601String(),
                'reference' => 'POS-'.$sale->id, 'amount' => $sale->total,
                'actor' => ApiPresenter::fullName($sale->confirmedBy?->first_name, $sale->confirmedBy?->last_name),
                'lines' => $sale->items->map(fn ($item) => [
                    'name' => $item->product_name, 'quantity' => $item->quantity,
                ])->all(),
            ];
        }

        // Match the sales report: one order belongs to the online store, even with multiple pickup sites.
        $online = $store ?? Store::where('system_key', 'online-store')->first();
        if ($online?->system_key === 'online-store') {
            $orders = Cart::with('productCarts.product')
                ->whereRaw('COALESCE(placed_at, created_at) >= ? AND COALESCE(placed_at, created_at) < ?', [$start, $end])
                ->get();
            foreach ($orders as $order) {
                if (in_array(ApiPresenter::normalizeOrderStatus($order->status), ['cart', 'cancelled'], true)) {
                    continue;
                }
                $rows[] = [
                    'type' => 'online_sale', 'store_id' => $online->id,
                    'occurred_at' => ($order->placed_at ?? $order->created_at)->toIso8601String(),
                    'reference' => $order->order_number ?: 'ORD-'.$order->id,
                    'amount' => $order->total_price_after_coupon,
                    'lines' => $order->productCarts->map(fn ($line) => [
                        'name' => $line->product_snapshot['name'] ?? $line->product?->name, 'quantity' => $line->count,
                    ])->all(),
                ];
            }
        }

        $visits = $scope(CustomerReturnVisit::query(), 'confirmed_at')->where('status', 'confirmed')
            ->with(['items.productCart.product', 'order', 'confirmedBy'])->get();
        foreach ($visits as $visit) {
            $accepted = $visit->items->whereIn('decision', ['accepted_sellable', 'accepted_damaged']);
            if ($accepted->isEmpty()) {
                continue;
            }
            $rows[] = [
                'type' => 'online_return', 'store_id' => $visit->store_id,
                'occurred_at' => $visit->confirmed_at->toIso8601String(),
                'reference' => 'RET-'.$visit->id, 'order_number' => $visit->order?->order_number,
                'amount' => $visit->actual_paid,
                'actor' => ApiPresenter::fullName($visit->confirmedBy?->first_name, $visit->confirmedBy?->last_name),
                'lines' => $accepted->map(fn ($item) => [
                    'name' => $item->product_snapshot['name'] ?? $item->productCart?->product?->name, 'quantity' => 1,
                ])->values()->all(),
            ];
        }
        foreach ($scope(TreasuryMovement::query(), 'posted_at')->where('movement_type', 'pos_return_refund')->get() as $refund) {
            $rows[] = [
                'type' => 'pos_return', 'store_id' => $refund->store_id,
                'occurred_at' => $refund->posted_at->toIso8601String(),
                'reference' => 'POS-RET-'.$refund->source_id, 'amount' => ltrim($refund->signed_amount, '-'),
            ];
        }

        foreach ($scope(StoreExpense::query(), 'paid_at')->with('recordedBy')->get() as $expense) {
            $rows[] = [
                'type' => 'expense', 'store_id' => $expense->store_id,
                'occurred_at' => $expense->paid_at->toIso8601String(),
                'reference' => 'M-'.str_pad((string) $expense->id, 6, '0', STR_PAD_LEFT),
                'description' => $expense->description, 'category' => $expense->category,
                'amount' => $expense->amount,
                'actor' => ApiPresenter::fullName($expense->recordedBy?->first_name, $expense->recordedBy?->last_name),
            ];
        }

        if ($store === null) {
            $requests = SpecialOrder::with('lines')->where('created_at', '>=', $start)->where('created_at', '<', $end)->get();
            foreach ($requests as $request) {
                $rows[] = [
                    'type' => $request->isWholesale() ? 'wholesale' : 'custom',
                    'occurred_at' => $request->created_at->toIso8601String(),
                    'reference' => '#'.$request->id, 'status' => $request->status,
                    'description' => $request->description ?? $request->organization_name,
                    'lines' => $request->lines->map(fn ($line) => [
                        'name' => $line->product_name ?: $line->description, 'quantity' => $line->quantity,
                    ])->all(),
                ];
            }
        }

        return $rows;
    }
}
