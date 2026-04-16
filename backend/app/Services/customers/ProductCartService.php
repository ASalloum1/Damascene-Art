<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use Illuminate\Support\Facades\DB;

class ProductCartService
{
    /**
     * @return array{cart: Cart}|null
     */
    public function delete(Customer $customer, int $productCartId): ?array
    {
        return DB::transaction(function () use ($customer, $productCartId): ?array {
            $productCart = ProductCart::query()
                ->whereKey($productCartId)
                ->whereHas('cart', function ($query) use ($customer): void {
                    $query
                        ->where('customer_id', $customer->id)
                        ->where('status', 'in-progres');
                })
                ->lockForUpdate()
                ->first();

            if (! $productCart) {
                return null;
            }

            $cart = Cart::query()
                ->whereKey($productCart->cart_id)
                ->lockForUpdate()
                ->firstOrFail();

            $rowTotal = (float) ($productCart->sum_price ?? 0);

            $cart->forceFill([
                'total_price_before_coupon' => max(0, (float) ($cart->total_price_before_coupon ?? 0) - $rowTotal),
                'total_price_after_coupon' => max(0, (float) ($cart->total_price_after_coupon ?? 0) - $rowTotal),
            ])->save();

            $productCart->delete();

            return [
                'cart' => $cart,
            ];
        });
    }

    /**
     * @return array{cart: Cart, product_cart: ProductCart|null}|null
     */
    public function decrement(Customer $customer, int $productCartId): ?array
    {
        return DB::transaction(function () use ($customer, $productCartId): ?array {
            $productCart = ProductCart::query()
                ->whereKey($productCartId)
                ->whereHas('cart', function ($query) use ($customer): void {
                    $query
                        ->where('customer_id', $customer->id)
                        ->where('status', 'in-progres');
                })
                ->with('product')
                ->lockForUpdate()
                ->first();

            if (! $productCart) {
                return null;
            }

            $product = $productCart->product;
            $unitPrice = (float) ($product?->new_price ?? $product?->old_price ?? 0);

            $cart = Cart::query()
                ->whereKey($productCart->cart_id)
                ->lockForUpdate()
                ->firstOrFail();

            $cart->forceFill([
                'total_price_before_coupon' => max(0, (float) ($cart->total_price_before_coupon ?? 0) - $unitPrice),
                'total_price_after_coupon' => max(0, (float) ($cart->total_price_after_coupon ?? 0) - $unitPrice),
            ])->save();

            if ((int) $productCart->count <= 1) {
                $productCart->delete();

                return [
                    'cart' => $cart,
                    'product_cart' => null,
                ];
            }

            $productCart->forceFill([
                'count' => (int) $productCart->count - 1,
                'sum_price' => max(0, (float) ($productCart->sum_price ?? 0) - $unitPrice),
            ])->save();

            return [
                'cart' => $cart,
                'product_cart' => $productCart->fresh()->load('product'),
            ];
        });
    }

    /**
     * @return array{cart: Cart, product_cart: ProductCart}|null
     */
    public function increment(Customer $customer, int $productCartId): ?array
    {
        return DB::transaction(function () use ($customer, $productCartId): ?array {
            $productCart = ProductCart::query()
                ->whereKey($productCartId)
                ->whereHas('cart', function ($query) use ($customer): void {
                    $query
                        ->where('customer_id', $customer->id)
                        ->where('status', 'in-progres');
                })
                ->lockForUpdate()
                ->first();

            if (! $productCart) {
                return null;
            }

            $product = $productCart->product()->firstOrFail();
            $unitPrice = (float) ($product->new_price ?? $product->old_price ?? 0);

            $productCart->forceFill([
                'count' => (int) $productCart->count + 1,
                'sum_price' => (float) ($productCart->sum_price ?? 0) + $unitPrice,
            ])->save();

            $cart = Cart::query()
                ->whereKey($productCart->cart_id)
                ->lockForUpdate()
                ->firstOrFail();

            $cart->forceFill([
                'total_price_before_coupon' => (float) ($cart->total_price_before_coupon ?? 0) + $unitPrice,
                'total_price_after_coupon' => (float) ($cart->total_price_after_coupon ?? 0) + $unitPrice,
            ])->save();

            return [
                'cart' => $cart,
                'product_cart' => $productCart->load('product'),
            ];
        });
    }

    /**
     * @return array{cart: Cart, product_cart: ProductCart}
     */
    public function store(Customer $customer, int $productId, int $count = 1): array
    {
        return DB::transaction(function () use ($customer, $productId, $count): array {
            $product = Product::query()->findOrFail($productId);
            $unitPrice = (float) ($product->new_price ?? $product->old_price ?? 0);
            $count = max(1, $count);
            $rowTotal = $unitPrice * $count;

            $cart = Cart::query()
                ->where('customer_id', $customer->id)
                ->where('status', 'in-progres')
                ->lockForUpdate()
                ->first();

            if (! $cart) {
                $cart = Cart::query()->create([
                    'customer_id' => $customer->id,
                    'status' => 'in-progres',
                    'total_price_before_coupon' => 0,
                    'total_price_after_coupon' => 0,
                ]);
            }

            $cart->forceFill([
                'total_price_before_coupon' => (float) ($cart->total_price_before_coupon ?? 0) + $rowTotal,
                'total_price_after_coupon' => (float) ($cart->total_price_after_coupon ?? 0) + $rowTotal,
            ])->save();

            $productCart = ProductCart::query()->create([
                'cart_id' => $cart->id,
                'count' => $count,
                'sum_price' => $rowTotal,
                'product_id' => $product->id,
            ]);

            return [
                'cart' => $cart,
                'product_cart' => $productCart->load('product'),
            ];
        });
    }
}
