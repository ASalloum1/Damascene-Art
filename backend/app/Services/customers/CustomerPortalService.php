<?php

namespace App\Services\customers;

use App\Models\Address;
use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\User;
use App\Services\online\OnlineInventoryService;
use App\Services\shared\NotificationService;
use App\Support\ApiPresenter;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Symfony\Component\HttpKernel\Exception\HttpException;

class CustomerPortalService
{
    public function __construct(
        private readonly NotificationService $notificationService,
        private readonly OnlineInventoryService $onlineInventoryService,
        private readonly CartPricingService $cartPricingService,
        private readonly CartLifecycleService $cartLifecycleService,
        private readonly LocationManagedCheckoutGuard $locationManagedCheckoutGuard,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function accountSummary(Customer $customer): array
    {
        $user = $customer->user()->firstOrFail();

        return [
            'profile' => $this->mapProfile($user),
            'stats' => [
                'orders_count' => Cart::query()
                    ->where('customer_id', $customer->id)
                    ->whereNotNull('status')
                    ->where('status', '!=', 'in-progres')
                    ->count(),
                'wish_list_count' => $customer->wishLists()->count(),
                'reviews_count' => $customer->rateFeedbacks()->count(),
                'addresses_count' => $customer->addresses()->count(),
            ],
            'latest_orders' => $this->orderQuery($customer)
                ->limit(3)
                ->get()
                ->map(fn (Cart $cart): array => $this->mapOrder($cart))
                ->values()
                ->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function profile(Customer $customer): array
    {
        return $this->mapProfile($customer->user()->firstOrFail());
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function updateProfile(Customer $customer, array $data): array
    {
        $user = $customer->user()->firstOrFail();

        $user->forceFill([
            'first_name' => $data['first_name'] ?? $user->first_name,
            'last_name' => $data['last_name'] ?? $user->last_name,
            'email' => $data['email'] ?? $user->email,
            'phone' => $data['phone'] ?? $user->phone,
            'address' => $data['address'] ?? $user->address,
        ])->save();

        return $this->mapProfile($user->fresh());
    }

    public function updatePassword(User $user, string $currentPassword, string $newPassword): void
    {
        if (! Hash::check($currentPassword, $user->password)) {
            throw new HttpException(422, 'The current password is incorrect.');
        }

        $user->forceFill([
            'password' => $newPassword,
        ])->save();
    }

    /**
     * @return array<string, mixed>
     */
    public function cartSummary(Customer $customer): array
    {
        $cart = $this->cartLifecycleService
            ->activeCartQuery($customer)
            ->with(['productCarts.product.category.store', 'shipping'])
            ->latest('id')
            ->first();

        $quote = $cart ? $this->cartPricingService->quoteCart($cart, $customer) : null;

        if ($cart && $quote) {
            $cart->forceFill([
                'total_price_before_coupon' => $quote['subtotal'],
                'total_price_after_coupon' => $quote['discounted_total'],
            ]);
            $cart->setAttribute('price_review_required', $quote['price_review_required']);
            $cart->setAttribute('price_review_token', $quote['price_review_token']);
        }

        $productCarts = $cart?->productCarts ?? collect();
        $shipping = $cart?->shipping;
        $subtotal = (float) ($quote['subtotal'] ?? 0);
        $discount = (float) ($quote['discount'] ?? 0);
        $shippingCost = $this->shippingCost(ApiPresenter::normalizeShippingType($shipping?->shipping_type));
        $wrappingCost = $this->wrappingCost(ApiPresenter::normalizeWrappingType($shipping?->wrapping_type));
        $itemsCount = (int) $productCarts->sum('count');

        return [
            'cart' => $cart,
            'count' => $itemsCount,
            'items_count' => $itemsCount,
            'products_count' => $productCarts->count(),
            'subtotal' => $subtotal,
            'discount' => $discount,
            'price_review_required' => $quote['price_review_required'] ?? false,
            'price_review_token' => $quote['price_review_token'] ?? null,
            'shipping_cost' => $shippingCost,
            'wrapping_cost' => $wrappingCost,
            'total' => max(0, (float) ($quote['discounted_total'] ?? 0) + $shippingCost + $wrappingCost),
            'product_carts' => $productCarts
                ->map(fn (ProductCart $productCart): array => $this->mapProductCart($productCart))
                ->values()
                ->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function searchProducts(?string $query, ?int $categoryId = null, ?int $storeId = null): array
    {
        $products = Product::query()
            ->with('category.store')
            ->when($query, function ($builder, string $query): void {
                $builder->where(function ($nested) use ($query): void {
                    $nested
                        ->where('name', 'like', '%'.$query.'%')
                        ->orWhereHas('category', fn ($categoryQuery) => $categoryQuery->where('name', 'like', '%'.$query.'%'))
                        ->orWhereHas('category.store', fn ($storeQuery) => $storeQuery->where('name', 'like', '%'.$query.'%'));
                });
            })
            ->when($categoryId, fn ($builder, int $categoryId) => $builder->where('category_id', $categoryId))
            ->when($storeId, fn ($builder, int $storeId) => $builder->whereHas('category', fn ($query) => $query->where('store_id', $storeId)))
            ->orderBy('id')
            ->get();

        $availability = $this->onlineInventoryService->customerAvailability($products);

        return [
            'query' => $query,
            'products' => $products
                ->map(fn (Product $product): array => $this->mapCatalogProduct($product, $availability[$product->id]))
                ->values()
                ->all(),
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function categoryProducts(Category $category): array
    {
        $products = $category->products()
            ->with('category.store')
            ->orderBy('id')
            ->get();
        $availability = $this->onlineInventoryService->customerAvailability($products);

        return $products
            ->map(fn (Product $product): array => $this->mapCatalogProduct($product, $availability[$product->id]))
            ->values()
            ->all();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function orders(Customer $customer): array
    {
        return $this->orderQuery($customer)
            ->get()
            ->map(fn (Cart $cart): array => $this->mapOrder($cart))
            ->values()
            ->all();
    }

    /**
     * @return array<string, mixed>
     */
    public function showOrder(Customer $customer, int $cartId): array
    {
        return $this->mapOrder($this->findOrderForCustomer($customer, $cartId));
    }

    /**
     * @return array<string, mixed>
     */
    public function trackOrder(Customer $customer, int $cartId): array
    {
        $cart = $this->findOrderForCustomer($customer, $cartId);
        $order = $this->mapOrder($cart);
        $order['tracking_steps'] = ApiPresenter::trackingSteps($cart);

        return $order;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function checkout(Customer $customer, array $data): array
    {
        $cart = DB::transaction(function () use ($customer, $data): Cart {
            $cart = $this->cartLifecycleService
                ->activeCartQuery($customer)
                ->with(['productCarts', 'shipping'])
                ->lockForUpdate()
                ->latest('id')
                ->first();

            if (! $cart) {
                throw new HttpException(404, 'No in progress cart found.');
            }

            if ($cart->productCarts->isEmpty()) {
                throw new HttpException(422, 'Your cart is empty.');
            }

            $this->cartPricingService->lockCartProducts($cart);
            $quote = $this->cartPricingService->quoteCart($cart, $customer);
            $this->cartPricingService->assertCurrentPriceReview(
                $quote,
                isset($data['price_review_token']) ? (string) $data['price_review_token'] : null,
            );

            $this->locationManagedCheckoutGuard->assertCartSupported($cart);

            $cart->forceFill([
                'total_price_before_coupon' => $quote['subtotal'],
                'total_price_after_coupon' => $quote['discounted_total'],
            ])->save();

            $user = $customer->user()->firstOrFail();
            $address = $this->resolveAddress($customer, $data);

            $user->forceFill([
                'first_name' => $data['first_name'] ?? $user->first_name,
                'last_name' => $data['last_name'] ?? $user->last_name,
                'phone' => $data['phone'] ?? $user->phone,
                'address' => $data['address'] ?? $address?->street ?? $user->address,
            ])->save();

            $status = ApiPresenter::normalizeOrderStatus($data['status'] ?? 'new');

            $cart->forceFill([
                'status' => $status,
                'payment_method' => ApiPresenter::normalizePaymentMethod((string) ($data['payment_method'] ?? 'credit_card')),
                'secondary_phone' => $data['phone'] ?? $user->phone,
                'note' => $data['note'] ?? $cart->note,
                'placed_at' => now(),
            ])->save();

            $cart->forceFill([
                'order_number' => ApiPresenter::orderNumber($cart),
            ])->save();

            Shipping::query()->updateOrCreate(
                ['cart_id' => $cart->id],
                [
                    'recipient_name' => trim(($data['first_name'] ?? $user->first_name).' '.($data['last_name'] ?? $user->last_name)),
                    'recipient_phone' => $data['phone'] ?? $user->phone,
                    'country' => $data['country'] ?? $address?->country,
                    'street' => $data['street'] ?? $address?->street,
                    'city' => $data['city'] ?? $address?->city,
                    'zip_code' => $data['zip_code'] ?? $address?->zip_code,
                    'shipping_type' => ApiPresenter::normalizeShippingType((string) ($data['shipping_type'] ?? 'standard')),
                    'wrapping_type' => ApiPresenter::normalizeWrappingType((string) ($data['wrapping_type'] ?? 'standard')),
                ],
            );

            foreach ($cart->productCarts as $productCart) {
                $product = $productCart->product;

                if (! $product) {
                    continue;
                }

                $remainingStock = max(0, (int) $product->amount - (int) $productCart->count);

                $product->forceFill([
                    'amount' => $remainingStock,
                    'status' => $remainingStock > 0 ? $product->status : 'out_of_stock',
                ])->save();

                $this->notificationService->notifyLowStock($product);
            }

            return $cart->fresh(['productCarts.product.category.store', 'shipping', 'customer.user']);
        });

        $this->notificationService->notifyNewOrder($cart);

        return $this->mapOrder($cart);
    }

    private function resolveAddress(Customer $customer, array $data): ?Address
    {
        if (! empty($data['address_id'])) {
            return Address::query()
                ->where('customer_id', $customer->id)
                ->find($data['address_id']);
        }

        return $customer->addresses()->latest('id')->first();
    }

    private function findOrderForCustomer(Customer $customer, int $cartId): Cart
    {
        $cart = $this->orderQuery($customer)
            ->where('id', $cartId)
            ->first();

        if (! $cart) {
            throw new HttpException(404, 'Order not found for your account.');
        }

        return $cart;
    }

    private function orderQuery(Customer $customer)
    {
        return Cart::query()
            ->where('customer_id', $customer->id)
            ->whereNotNull('status')
            ->where('status', '!=', 'in-progres')
            ->with(['productCarts.product.category.store', 'shipping', 'customer.user'])
            ->latest('placed_at')
            ->latest('id');
    }

    /**
     * @return array<string, mixed>
     */
    private function mapProfile(User $user): array
    {
        return [
            'id' => $user->id,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'full_name' => ApiPresenter::fullName($user->first_name, $user->last_name),
            'email' => $user->email,
            'phone' => $user->phone,
            'address' => $user->address,
            'type' => $user->type,
            'status' => ApiPresenter::normalizeUserStatus($user->status),
            'status_label' => ApiPresenter::userStatusLabel($user->status),
            'registered_at' => $user->created_at,
            'last_active_at' => $user->last_active_at,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapCatalogProduct(Product $product, ?int $amount = null): array
    {
        return [
            'id' => $product->id,
            'name' => $product->name,
            'details' => $product->details,
            'image' => $product->image,
            'price' => (float) ($product->new_price ?? $product->old_price ?? 0),
            'old_price' => $product->old_price,
            'new_price' => $product->new_price,
            'amount' => $amount ?? (int) $product->amount,
            'status' => ApiPresenter::normalizeProductStatus($product->status),
            'status_label' => ApiPresenter::productStatusLabel($product->status),
            'average_rate' => $product->average_rate,
            'category' => $product->category ? [
                'id' => $product->category->id,
                'name' => $product->category->name,
            ] : null,
            'store' => $product->category?->store ? [
                'id' => $product->category->store->id,
                'name' => $product->category->store->name,
            ] : null,
            'created_at' => $product->created_at,
            'updated_at' => $product->updated_at,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapOrder(Cart $cart): array
    {
        $merchandiseTotal = (float) ($cart->total_price_after_coupon ?? $cart->total_price_before_coupon ?? 0);
        $subtotal = (float) ($cart->total_price_before_coupon ?? 0);
        $discount = max(0, $subtotal - $merchandiseTotal);
        $shippingCost = $this->shippingCost(ApiPresenter::normalizeShippingType($cart->shipping?->shipping_type));
        $wrappingCost = $this->wrappingCost(ApiPresenter::normalizeWrappingType($cart->shipping?->wrapping_type));
        $stores = $cart->productCarts
            ->map(fn (ProductCart $productCart) => $productCart->product?->category?->store)
            ->filter()
            ->unique('id')
            ->values();

        return [
            'id' => $cart->id,
            'order_number' => ApiPresenter::orderNumber($cart),
            'status' => ApiPresenter::normalizeOrderStatus($cart->status),
            'status_label' => ApiPresenter::orderStatusLabel($cart->status),
            'payment_method' => ApiPresenter::normalizePaymentMethod($cart->payment_method),
            'payment_method_label' => ApiPresenter::paymentMethodLabel($cart->payment_method),
            'coupon_name' => $cart->coupon_name,
            'feedback' => $cart->feedback,
            'rate' => $cart->rate,
            'note' => $cart->note,
            'secondary_phone' => $cart->secondary_phone,
            'items_count' => (int) $cart->productCarts->sum('count'),
            'products_count' => $cart->productCarts->count(),
            'subtotal' => $subtotal,
            'discount' => $discount,
            'shipping_cost' => $shippingCost,
            'wrapping_cost' => $wrappingCost,
            'total_price' => $merchandiseTotal + $shippingCost + $wrappingCost,
            'total_price_before_coupon' => $cart->total_price_before_coupon,
            'total_price_after_coupon' => $cart->total_price_after_coupon,
            'customer' => $cart->customer?->user ? $this->mapProfile($cart->customer->user) : null,
            'stores' => $stores->map(fn ($store) => [
                'id' => $store->id,
                'name' => $store->name,
            ])->values()->all(),
            'shipping' => ApiPresenter::mapShipping($cart->shipping),
            'product_carts' => $cart->productCarts
                ->map(fn (ProductCart $productCart): array => $this->mapProductCart($productCart))
                ->values()
                ->all(),
            'placed_at' => $cart->placed_at,
            'created_at' => $cart->created_at,
            'updated_at' => $cart->updated_at,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapProductCart(ProductCart $productCart): array
    {
        $product = $productCart->product;

        $mapped = [
            'id' => $productCart->id,
            'cart_id' => $productCart->cart_id,
            'product_id' => $productCart->product_id,
            'count' => (int) $productCart->count,
            'sum_price' => $productCart->sum_price,
            'product' => $product ? $this->mapCatalogProduct($product) : null,
        ];

        if ($productCart->getAttribute('current_unit_price') !== null) {
            $mapped['current_unit_price'] = (float) $productCart->current_unit_price;
            $mapped['current_sum_price'] = (float) $productCart->current_sum_price;
            $mapped['price_changed'] = (bool) $productCart->price_changed;
        }

        return $mapped;
    }

    private function shippingCost(string $shippingType): float
    {
        return match ($shippingType) {
            'express' => 65.0,
            default => 35.0,
        };
    }

    private function wrappingCost(string $wrappingType): float
    {
        return match ($wrappingType) {
            'wooden_box' => 20.0,
            'gift' => 30.0,
            default => 0.0,
        };
    }
}
