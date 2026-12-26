<?php

namespace App\Services\customers;

use App\Http\Resources\Orders\LatestOrderResource;
use App\Models\Cart;
use App\Models\Customer;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

class CartService
{
    public function __construct(
        private readonly CartPricingService $cartPricingService,
        private readonly CartLifecycleService $cartLifecycleService,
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
            ->map(fn (Cart $cart): array => LatestOrderResource::make($cart)->resolve())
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
}
