<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use Illuminate\Support\Facades\DB;

class ProductCartService
{
    public function __construct(
        private readonly CartPricingService $cartPricingService,
        private readonly CartLifecycleService $cartLifecycleService,
    ) {}

    /**
     * @return array{cart: Cart}|null
     */
    public function delete(Customer $customer, int $productCartId): ?array
    {
        return DB::transaction(function () use ($customer, $productCartId): ?array {
            $locked = $this->lockProductCart($customer, $productCartId);

            if (! $locked) {
                return null;
            }

            [$cart, $productCart] = $locked;

            $productCart->delete();
            $this->cartLifecycleService->markItemsChanged($cart);
            $this->cartPricingService->recalculateCart($cart, $customer);
            $this->cartPricingService->presentCartQuote($cart, $customer);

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
            $locked = $this->lockProductCart($customer, $productCartId);

            if (! $locked) {
                return null;
            }

            [$cart, $productCart] = $locked;
            $product = $productCart->product_id
                ? Product::query()->whereKey($productCart->product_id)->lockForUpdate()->first()
                : null;
            $productCart->setRelation('product', $product);
            $unitPrice = (float) ($product?->new_price ?? $product?->old_price ?? 0);

            if ((int) $productCart->count <= 1) {
                $productCart->delete();
                $this->cartLifecycleService->markItemsChanged($cart);
                $this->cartPricingService->recalculateCart($cart, $customer);
                $this->cartPricingService->presentCartQuote($cart, $customer);

                return [
                    'cart' => $cart,
                    'product_cart' => null,
                ];
            }

            $productCart->forceFill([
                'count' => (int) $productCart->count - 1,
                'sum_price' => max(0, (float) ($productCart->sum_price ?? 0) - $unitPrice),
            ])->save();
            $this->cartLifecycleService->markItemsChanged($cart);
            $this->cartPricingService->recalculateCart($cart, $customer);
            $this->cartPricingService->presentCartQuote($cart, $customer);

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
            $locked = $this->lockProductCart($customer, $productCartId);

            if (! $locked) {
                return null;
            }

            [$cart, $productCart] = $locked;
            $product = Product::query()
                ->customerVisible()
                ->whereKey($productCart->product_id)
                ->lockForUpdate()
                ->firstOrFail();
            $productCart->setRelation('product', $product);
            $unitPrice = (float) ($product->new_price ?? $product->old_price ?? 0);

            $productCart->forceFill([
                'count' => (int) $productCart->count + 1,
                'sum_price' => (float) ($productCart->sum_price ?? 0) + $unitPrice,
            ])->save();
            $this->cartLifecycleService->markItemsChanged($cart);
            $this->cartPricingService->recalculateCart($cart, $customer);
            $this->cartPricingService->presentCartQuote($cart, $customer);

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
            $product = Product::query()
                ->customerVisible()
                ->whereKey($productId)
                ->lockForUpdate()
                ->firstOrFail();
            $unitPrice = (float) ($product->new_price ?? $product->old_price ?? 0);
            $count = max(1, $count);
            $rowTotal = $unitPrice * $count;

            $cart = $this->cartLifecycleService
                ->activeCartQuery($customer)
                ->lockForUpdate()
                ->first();

            if (! $cart) {
                $cart = Cart::query()->create([
                    'customer_id' => $customer->id,
                    'status' => 'in-progres',
                    'total_price_before_coupon' => 0,
                    'total_price_after_coupon' => 0,
                    'pricing_revision' => 0,
                ]);
            }

            $productCart = ProductCart::query()->create([
                'cart_id' => $cart->id,
                'count' => $count,
                'sum_price' => $rowTotal,
                'product_id' => $product->id,
            ]);
            $this->cartLifecycleService->markItemsChanged($cart);
            $this->cartPricingService->recalculateCart($cart, $customer);
            $this->cartPricingService->presentCartQuote($cart, $customer);

            return [
                'cart' => $cart,
                'product_cart' => $productCart->load('product'),
            ];
        });
    }

    /** @return array{0: Cart, 1: ProductCart}|null */
    private function lockProductCart(Customer $customer, int $productCartId): ?array
    {
        $cartId = ProductCart::query()->whereKey($productCartId)->value('cart_id');

        if (! $cartId) {
            return null;
        }

        $cart = $this->cartLifecycleService
            ->activeCartQuery($customer)
            ->whereKey($cartId)
            ->lockForUpdate()
            ->first();

        if (! $cart) {
            return null;
        }

        $productCart = $cart->productCarts()
            ->whereKey($productCartId)
            ->lockForUpdate()
            ->first();

        return $productCart ? [$cart, $productCart] : null;
    }
}
