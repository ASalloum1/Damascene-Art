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
        private readonly ProductService $productService,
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
            $product = $this->lockProductForAddition($cart, $productCart->product_id, 1);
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
                'product_cart' => $productCart,
            ];
        });
    }

    /**
     * @return array{cart: Cart, product_cart: ProductCart}
     */
    public function store(Customer $customer, int $productId, int $count = 1): array
    {
        return DB::transaction(function () use ($customer, $productId, $count): array {
            // Serialize first additions too, when there is no cart row yet to lock.
            Customer::query()->whereKey($customer->id)->lockForUpdate()->firstOrFail();
            $cart = $this->cartLifecycleService
                ->activeCartQuery($customer)
                ->latest('id')
                ->lockForUpdate()
                ->first();

            $count = max(1, $count);
            $product = $this->lockProductForAddition($cart, $productId, $count);
            $unitPrice = (float) ($product->new_price ?? $product->old_price ?? 0);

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
                'sum_price' => $unitPrice * $count,
                'product_id' => $product->id,
            ]);
            $this->cartLifecycleService->markItemsChanged($cart);
            $this->cartPricingService->recalculateCart($cart, $customer);
            $this->cartPricingService->presentCartQuote($cart, $customer);

            return [
                'cart' => $cart,
                'product_cart' => $productCart->setRelation('product', $product),
            ];
        });
    }

    private function lockProductForAddition(?Cart $cart, ?int $productId, int $count): Product
    {
        $product = Product::query()->customerVisible()->whereKey($productId)->lockForUpdate()->first();
        if (! $product) {
            $this->rejectAddition(404, 'product_unavailable',
                'This product is no longer available.', 'لم يعد هذا المنتج متاحاً.');
        }

        $this->productService->withPurchaseLimit($product);
        if ($product->amount <= 0) {
            $this->rejectAddition(409, 'sold_out', 'This product is sold out.', 'نفدت كمية هذا المنتج.');
        }

        $inCart = $cart?->productCarts()->where('product_id', $product->id)->sum('count') ?? 0;
        if ($inCart + $count <= $product->max_quantity) {
            return $product;
        }

        if ($product->max_quantity < $product->amount) {
            $this->rejectAddition(422, 'cart_quantity_limit',
                'This exceeds the per-order limit for this product.',
                'تتجاوز هذه الكمية الحد المسموح لهذا المنتج في الطلب الواحد.');
        }

        $this->rejectAddition(409, 'insufficient_stock',
            'The quantity in your cart would exceed available stock.',
            'ستتجاوز الكمية في سلتك المخزون المتاح.');
    }

    private function rejectAddition(int $status, string $code, string $english, string $arabic): never
    {
        $message = request()->getPreferredLanguage(['en', 'ar']) === 'ar' ? $arabic : $english;
        $body = ['code' => $code, 'message' => $message];
        if ($status === 422) {
            $body['errors'] = ['count' => [$message]];
        }

        abort(response()->json($body, $status));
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
