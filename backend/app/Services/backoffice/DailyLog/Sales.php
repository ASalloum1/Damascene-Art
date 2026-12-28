<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\Cart;
use App\Models\InStoreSale;
use App\Models\Store;
use App\Support\ApiPresenter;

final class Sales
{
    /**
     * @scramble-return list<array{
     *     id: string, type: 'pos_sale', store_id: int, occurred_at: string, reference: string, amount: string, actor: string,
     *     subtotal: string, coupon_code: string|null, coupon_discount: string,
     *     lines: list<array{name: string|null, quantity: int, unit_price: string, line_total: string, image_urls: list<string>}>,
     * }|array{
     *     id: string, type: 'online_sale', store_id: int, occurred_at: string, reference: string, order_id: int, amount: string,
     *     lines: list<array{name: string|null, quantity: int, image_urls: list<string>}>,
     * }>
     */
    public function entries(DailyLogScope $scope): array
    {
        $rows = [];
        foreach ($scope->atStore(InStoreSale::query(), 'confirmed_at')->with(['items.product.productImages', 'confirmedBy'])->get() as $sale) {
            $rows[] = [
                'id' => 'pos_sale:'.$sale->id, 'type' => 'pos_sale', 'store_id' => $sale->store_id,
                'occurred_at' => $sale->confirmed_at->toIso8601String(),
                'reference' => $sale->invoiceNumber(), 'amount' => $sale->total,
                // The rest of the till's receipt, so that it can be printed again from the log.
                'subtotal' => $sale->subtotal, 'coupon_code' => $sale->coupon_code, 'coupon_discount' => $sale->coupon_discount,
                'actor' => ApiPresenter::fullName($sale->confirmedBy?->first_name, $sale->confirmedBy?->last_name),
                'lines' => $sale->items->map(fn ($item) => [
                    'name' => $item->product_name, 'quantity' => $item->quantity,
                    'unit_price' => $item->unit_price, 'line_total' => $item->line_total,
                    'image_urls' => $item->product?->images ?? [],
                ])->all(),
            ];
        }

        // Match the sales report: one order belongs to the online store, even with multiple pickup sites.
        $online = $scope->store ?? Store::where('system_key', 'online-store')->first();
        if ($online?->system_key === 'online-store') {
            $orders = Cart::with('productCarts.product.productImages')->withCasts(['total_price_after_coupon' => 'decimal:2'])
                ->onlineSalesBetween($scope->day->startUtc(), $scope->day->endUtc())->get();
            foreach ($orders as $order) {
                $rows[] = [
                    'id' => 'online_sale:'.$order->id, 'type' => 'online_sale', 'store_id' => $online->id,
                    'occurred_at' => ($order->placed_at ?? $order->created_at)->toIso8601String(),
                    'reference' => ApiPresenter::orderNumber($order), 'order_id' => $order->id,
                    'amount' => $order->total_price_after_coupon ?? '0.00',
                    'lines' => $order->productCarts->map(fn ($line) => [
                        'name' => $line->product_snapshot['name'] ?? $line->product?->name, 'quantity' => $line->count,
                        'image_urls' => $line->product?->images ?? [],
                    ])->all(),
                ];
            }
        }

        return $rows;
    }
}
