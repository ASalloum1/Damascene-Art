<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\Cart;
use App\Models\InStoreSale;
use App\Models\Store;
use App\Support\ApiPresenter;

final class Sales
{
    public function entries(DailyLogScope $scope): array
    {
        $rows = [];
        foreach ($scope->atStore(InStoreSale::query(), 'confirmed_at')->with(['items', 'confirmedBy'])->get() as $sale) {
            $rows[] = [
                'id' => 'pos_sale:'.$sale->id, 'type' => 'pos_sale', 'store_id' => $sale->store_id,
                'occurred_at' => $sale->confirmed_at->toIso8601String(),
                'reference' => $sale->invoiceNumber(), 'amount' => $sale->total,
                'actor' => ApiPresenter::fullName($sale->confirmedBy?->first_name, $sale->confirmedBy?->last_name),
                'lines' => $sale->items->map(fn ($item) => [
                    'name' => $item->product_name, 'quantity' => $item->quantity,
                ])->all(),
            ];
        }

        // Match the sales report: one order belongs to the online store, even with multiple pickup sites.
        $online = $scope->store ?? Store::where('system_key', 'online-store')->first();
        if ($online?->system_key === 'online-store') {
            $orders = Cart::with('productCarts.product')->withCasts(['total_price_after_coupon' => 'decimal:2'])
                ->whereRaw('COALESCE(placed_at, created_at) >= ? AND COALESCE(placed_at, created_at) < ?', [$scope->day->startUtc(), $scope->day->endUtc()])
                ->get();
            foreach ($orders as $order) {
                if (in_array(ApiPresenter::normalizeOrderStatus($order->status), ['cart', 'cancelled', 'refused'], true)) {
                    continue;
                }
                $rows[] = [
                    'id' => 'online_sale:'.$order->id, 'type' => 'online_sale', 'store_id' => $online->id,
                    'occurred_at' => ($order->placed_at ?? $order->created_at)->toIso8601String(),
                    'reference' => ApiPresenter::orderNumber($order),
                    'amount' => $order->total_price_after_coupon ?? '0.00',
                    'lines' => $order->productCarts->map(fn ($line) => [
                        'name' => $line->product_snapshot['name'] ?? $line->product?->name, 'quantity' => $line->count,
                    ])->all(),
                ];
            }
        }

        return $rows;
    }
}
