<?php

namespace App\Services\backoffice;

use App\Models\Cart;
use App\Models\Store;
use Illuminate\Validation\ValidationException;

final class CourierExpenseOrder
{
    public function resolve(Store $store, string $category, string $number): Cart
    {
        $orders = Cart::query()
            ->where('order_number', $number)
            ->where('status', 'refused')
            ->whereHas('refusal', fn ($query) => $query->where('destination_store_id', $store->id))
            ->limit(2)->get();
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
