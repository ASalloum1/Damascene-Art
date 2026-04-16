<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Models\Customer;
use Illuminate\Database\Eloquent\Collection;

class CartService
{
    public function inProgressCart(Customer $customer): ?Cart
    {
        return Cart::query()
            ->where('customer_id', $customer->id)
            ->where('status', 'in-progres')
            ->with([
                'productCarts.product',
            ])
            ->latest('id')
            ->first();
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    public function allRateFeedbacks()
    {
        return Cart::query()
            ->with(['customer.user:id,first_name,last_name'])
            ->select(['id', 'customer_id', 'rate', 'feedback', 'created_at', 'updated_at'])
            ->orderBy('id')
            ->get()
            ->map(function ($cart): array {
                $customerName = trim(
                    $cart->customer->user->first_name.' '.$cart->customer->user->last_name
                );

                return [
                    'id' => $cart->id,
                    'customer_id' => $cart->customer_id,
                    'customer_name' => $customerName,
                    'rate' => $cart->rate,
                    'feedback' => $cart->feedback,
                    'created_at' => $cart->created_at,
                    'updated_at' => $cart->updated_at,
                ];
            });
    }
}
