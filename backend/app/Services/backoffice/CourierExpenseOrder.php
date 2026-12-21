<?php

namespace App\Services\backoffice;

use App\Models\Cart;
use App\Models\Store;
use App\Support\ApiPresenter;
use Illuminate\Validation\ValidationException;

final class CourierExpenseOrder
{
    public function resolve(Store $store, string $category, string $number): Cart
    {
        $orders = Cart::query()
            ->where(function ($query) use ($number) {
                $query->where('order_number', $number);
                // Older orders display a number derived from the Damascus day and id.
                if (preg_match('/^ORD-\d{8}-(\d{4,})$/D', $number, $parts)) {
                    $query->orWhere(fn ($legacy) => $legacy->whereNull('order_number')->whereKey((int) $parts[1]));
                }
            })
            ->where('status', 'refused')
            ->whereHas('refusal', fn ($query) => $query->where('destination_store_id', $store->id))
            ->limit(2)->get(['id', 'order_number', 'placed_at', 'created_at'])
            ->filter(fn (Cart $order) => ApiPresenter::orderNumber($order) === $number);
        // Never reveal whether a number belongs to another location or a different order status.
        if ($category !== 'transport' || $orders->count() !== 1) {
            throw ValidationException::withMessages([
                'order_number' => request()->getPreferredLanguage(['ar', 'en']) === 'en'
                    ? 'To link a courier fee, choose Transport and enter a refused order sent back to this store.'
                    : 'لربط أجرة المندوب، اختر النقل وأدخل رقم طلب مرفوض عند الاستلام أُرسل طرده إلى هذا المتجر.',
            ]);
        }

        return $orders->first();
    }
}
