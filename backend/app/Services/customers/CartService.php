<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Support\ApiPresenter;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

class CartService
{
    public function __construct(
        private readonly CartPricingService $cartPricingService,
        private readonly CartLifecycleService $cartLifecycleService,
        private readonly OrderTotals $orderTotals,
    ) {}

    public function inProgressCart(Customer $customer): ?Cart
    {
        $cart = $this->cartLifecycleService
            ->activeCartQuery($customer)
            ->with([
                'productCarts.product',
            ])
            ->latest('id')
            ->first();

        if ($cart) {
            $this->cartPricingService->presentCartQuote($cart, $customer);
        }

        return $cart;
    }

    public function applyCoupon(Customer $customer, string $code): ?Cart
    {
        return DB::transaction(function () use ($customer, $code): ?Cart {
            $cart = $this->cartLifecycleService
                ->activeCartQuery($customer)
                ->latest('id')
                ->lockForUpdate()
                ->first();

            if (! $cart) {
                return null;
            }

            $coupon = $this->cartPricingService->findActiveCouponForCustomer($customer, $code);

            if (! $coupon) {
                throw new HttpException(404, 'Coupon not found for your account.');
            }

            $this->cartPricingService->recalculateCart($cart, $customer);
            $this->cartPricingService->applyCouponToCart($cart, $coupon);
            $this->cartLifecycleService->markPricingChanged($cart);

            $cart = $cart->fresh(['productCarts.product']);
            $this->cartPricingService->presentCartQuote($cart, $customer);

            return $cart;
        });
    }

    public function removeCoupon(Customer $customer): ?Cart
    {
        return DB::transaction(function () use ($customer): ?Cart {
            $cart = $this->cartLifecycleService
                ->activeCartQuery($customer)
                ->latest('id')
                ->lockForUpdate()
                ->first();

            if (! $cart) {
                return null;
            }

            if ($cart->coupon_name !== null) {
                $cart->forceFill(['coupon_name' => null])->save();
                $this->cartPricingService->recalculateCart($cart, $customer);
                // The price review token covers the coupon, so an approval given with it no longer holds.
                $this->cartLifecycleService->markPricingChanged($cart);
            }

            $cart = $cart->fresh(['productCarts.product']);
            $this->cartPricingService->presentCartQuote($cart, $customer);

            return $cart;
        });
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    public function latestOrders(Customer $customer, int $limit = 3)
    {
        return Cart::query()
            ->where('customer_id', $customer->id)
            ->whereNotNull('status')
            ->where('status', '!=', 'in-progres')
            ->with([
                'productCarts.product',
                'shipping',
            ])
            // Newest placed first, as «طلباتي» lists them (CustomerPortalService::orderQuery).
            ->latest('placed_at')
            ->latest('id')
            ->limit($limit)
            ->get()
            ->map(function (Cart $cart): array {
                return [
                    'id' => $cart->id,
                    'order_number' => ApiPresenter::orderNumber($cart),
                    'status' => $cart->status,
                    'coupon_name' => $cart->coupon_name,
                    'feedback' => $cart->feedback,
                    'rate' => $cart->rate,
                    'note' => $cart->note,
                    'secondary_phone' => $cart->secondary_phone,
                    'items_count' => (int) $cart->productCarts->sum('count'),
                    'products_count' => $cart->productCarts->count(),
                    // The full total, as «طلباتي» shows it: shipping and wrapping included.
                    'total_price' => $this->orderTotals->forCart($cart)['total_price'],
                    'total_price_before_coupon' => $cart->total_price_before_coupon,
                    'total_price_after_coupon' => $cart->total_price_after_coupon,
                    'shipping' => $this->mapShipping($cart->shipping),
                    'product_carts' => $cart->productCarts
                        ->map(fn (ProductCart $productCart): array => $this->mapProductCart($productCart))
                        ->values()
                        ->all(),
                    'placed_at' => $cart->placed_at,
                    'created_at' => $cart->created_at,
                    'updated_at' => $cart->updated_at,
                ];
            })
            ->values();
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    public function customerRateFeedbacks(Customer $customer)
    {
        return Cart::query()
            ->where('customer_id', $customer->id)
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

    /**
     * @return array<string, mixed>|null
     */
    private function mapShipping(?Shipping $shipping): ?array
    {
        if (! $shipping) {
            return null;
        }

        return [
            'id' => $shipping->id,
            'country' => $shipping->country,
            'street' => $shipping->street,
            'city' => $shipping->city,
            'zip_code' => $shipping->zip_code,
            'shipping_type' => $shipping->shipping_type,
            'created_at' => $shipping->created_at,
            'updated_at' => $shipping->updated_at,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapProductCart(ProductCart $productCart): array
    {
        $product = $productCart->product;

        return [
            'id' => $productCart->id,
            'cart_id' => $productCart->cart_id,
            'product_id' => $productCart->product_id,
            'count' => (int) $productCart->count,
            'sum_price' => $productCart->sum_price,
            'created_at' => $productCart->created_at,
            'updated_at' => $productCart->updated_at,
            'product' => $product ? [
                'id' => $product->id,
                'name' => $product->name,
                'image' => $product->image,
                'status' => $product->status,
                'old_price' => $product->old_price,
                'new_price' => $product->new_price,
            ] : null,
        ];
    }
}
