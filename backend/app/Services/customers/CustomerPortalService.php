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
use App\Services\Auth\RevokeUserCredentials;
use App\Services\online\OnlineInventoryService;
use App\Services\shared\NotificationService;
use App\Services\shared\OrderRefundPriceAllocator;
use App\Support\ApiPresenter;
use App\Support\ProductImagePath;
use App\Support\ReviewVisibility;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class CustomerPortalService
{
    /** FR-021: how many similar products a product page suggests. */
    public const SIMILAR_LIMIT = 4;

    /** FR-021: a product from another category is similar within this share of the price. */
    public const SIMILAR_PRICE_BAND = 0.2;

    public function __construct(
        private readonly NotificationService $notificationService,
        private readonly OnlineInventoryService $onlineInventoryService,
        private readonly CartPricingService $cartPricingService,
        private readonly CartLifecycleService $cartLifecycleService,
        private readonly OrderStockAllocator $orderStockAllocator,
        private readonly ShippingQuoteService $shippingQuoteService,
        private readonly OrderRefundPriceAllocator $orderRefundPriceAllocator,
        private readonly ProductShapeRanking $productShapeRanking,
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
        app(RevokeUserCredentials::class)->changePassword($user, $newPassword, $currentPassword);
    }

    /**
     * @return array<string, mixed>
     */
    public function cartSummary(Customer $customer): array
    {
        $cart = $this->cartLifecycleService
            ->activeCartQuery($customer)
            ->with(['productCarts.product.category.store', 'productCarts.allocations.store', 'shipping'])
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
        $availability = $this->onlineInventoryService->customerAvailability(
            $productCarts->pluck('product')->filter(),
        );
        $subtotal = (float) ($quote['subtotal'] ?? 0);
        $discount = (float) ($quote['discount'] ?? 0);
        $shippingCost = $this->shippingQuoteService->fee(
            ApiPresenter::normalizeShippingType($shipping?->shipping_type),
            $shipping?->country,
            $shipping?->city,
        );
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
                ->map(fn (ProductCart $productCart): array => $this->mapProductCart(
                    $productCart,
                    $availability[(int) $productCart->product_id] ?? 0,
                ))
                ->values()
                ->all(),
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function checkoutQuote(Customer $customer, array $data): array
    {
        $address = $this->resolveAddress($customer, $data);
        if (! $address) {
            throw ValidationException::withMessages([
                'address_id' => 'Choose a delivery address saved to your account.',
            ]);
        }

        $cart = $this->cartLifecycleService
            ->activeCartQuery($customer)
            ->with('productCarts.product')
            ->latest('id')
            ->first();
        $pricing = $cart
            ? $this->cartPricingService->quoteCart($cart, $customer)
            : ['subtotal' => 0.0, 'discount' => 0.0, 'discounted_total' => 0.0];
        $shippingType = ApiPresenter::normalizeShippingType((string) $data['shipping_type']);
        $wrappingType = ApiPresenter::normalizeWrappingType((string) ($data['wrapping_type'] ?? 'standard'));
        $shippingCost = $this->shippingQuoteService->fee($shippingType, $address->country, $address->city);
        $wrappingCost = $this->wrappingCost($wrappingType);

        return [
            'destination' => [
                'country' => $address->country,
                'city' => $address->city,
            ],
            'shipping_type' => $shippingType,
            'subtotal' => (float) $pricing['subtotal'],
            'discount' => (float) $pricing['discount'],
            'shipping_cost' => $shippingCost,
            'wrapping_cost' => $wrappingCost,
            'total' => max(0, (float) $pricing['discounted_total'] + $shippingCost + $wrappingCost),
            'price_review_required' => (bool) ($pricing['price_review_required'] ?? false),
            'price_review_token' => $pricing['price_review_token'] ?? null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function searchProducts(?string $query, ?int $categoryId = null, ?int $storeId = null): array
    {
        $products = Product::query()
            ->customerVisible()
            ->where('online_hidden', false)
            ->with(['category.store', 'productImages'])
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
            ->customerVisible()
            ->where('online_hidden', false)
            ->with(['category.store', 'productImages'])
            ->orderBy('id')
            ->get();
        $availability = $this->onlineInventoryService->customerAvailability($products);

        return $products
            ->map(fn (Product $product): array => $this->mapCatalogProduct($product, $availability[$product->id]))
            ->values()
            ->all();
    }

    /**
     * Similar products for a product page (FR-021): the products whose photos
     * look most like this one's, closest first, once the queue has ranked them
     * (ADR 0032). The rest come from the same category first, then others
     * priced within 20% of this one, each group ordered by the closest price.
     * Hidden and out-of-stock products are left out.
     *
     * @return array<int, array<string, mixed>>
     */
    public function similarProducts(int $productId): array
    {
        $product = Product::query()
            ->customerVisible()
            ->where('online_hidden', false)
            ->find($productId);

        if (! $product) {
            throw new HttpException(404, 'Product not found.');
        }

        $price = $this->catalogPrice($product);
        $low = $price * (1 - self::SIMILAR_PRICE_BAND);
        $high = $price * (1 + self::SIMILAR_PRICE_BAND);
        $shapeRanks = array_flip($this->productShapeRanking->rankedIds($product) ?? []);

        $candidates = Product::query()
            ->customerVisible()
            ->where('online_hidden', false)
            ->whereKeyNot($product->id)
            ->where(function ($query) use ($product, $low, $high, $shapeRanks): void {
                $query
                    ->whereIn('id', array_keys($shapeRanks))
                    ->orWhere('category_id', $product->category_id)
                    // Connection::bindValues binds floats as PDO::PARAM_STR, and in SQLite a COALESCE() result has no
                    // affinity to turn that text back into a number before comparing (sqlite.org/datatype3.html, 4.2).
                    ->orWhereRaw('COALESCE(new_price, old_price, 0) BETWEEN CAST(? AS DECIMAL(12, 2)) AND CAST(? AS DECIMAL(12, 2))', [$low, $high]);
            })
            ->with(['category.store', 'productImages'])
            ->get();
        $availability = $this->onlineInventoryService->customerAvailability($candidates);

        return $candidates
            ->filter(fn (Product $candidate): bool => ($availability[$candidate->id] ?? 0) > 0)
            ->sortBy([
                fn (Product $a, Product $b): int => ($shapeRanks[$a->id] ?? PHP_INT_MAX) <=> ($shapeRanks[$b->id] ?? PHP_INT_MAX),
                fn (Product $a, Product $b): int => ($b->category_id === $product->category_id) <=> ($a->category_id === $product->category_id),
                fn (Product $a, Product $b): int => abs($this->catalogPrice($a) - $price) <=> abs($this->catalogPrice($b) - $price),
                fn (Product $a, Product $b): int => $a->id <=> $b->id,
            ])
            ->take(self::SIMILAR_LIMIT)
            ->map(fn (Product $candidate): array => $this->mapCatalogProduct($candidate, $availability[$candidate->id]))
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
        $cartId = $this->cartLifecycleService
            ->activeCartQuery($customer)
            ->latest('id')
            ->value('id');

        if (! $cartId) {
            throw new HttpException(404, 'No in progress cart found.');
        }

        $cart = DB::transaction(function () use ($customer, $data, $cartId): Cart {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::table('carts')
                    ->where('id', $cartId)
                    ->update(['updated_at' => DB::raw('updated_at')]);
            }

            $cart = $this->cartLifecycleService
                ->activeCartQuery($customer)
                ->whereKey($cartId)
                ->with(['productCarts', 'shipping'])
                ->lockForUpdate()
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

            $allocations = $this->orderStockAllocator->allocate($cart);
            $this->persistProductSnapshots($cart, $quote['discounted_total']);

            foreach ($allocations as $allocation) {
                if ($allocation->stock_type !== 'legacy') {
                    continue;
                }

                $line = $cart->productCarts->firstWhere('id', $allocation->product_cart_id);
                if ($line?->product) {
                    $this->notificationService->notifyLowStock($line->product->fresh());
                }
            }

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

            $shippingType = ApiPresenter::normalizeShippingType((string) ($data['shipping_type'] ?? 'standard'));
            $wrappingType = ApiPresenter::normalizeWrappingType((string) ($data['wrapping_type'] ?? 'standard'));
            $country = $data['country'] ?? $address?->country;
            $city = $data['city'] ?? $address?->city;
            $shippingFee = $this->shippingQuoteService->fee($shippingType, $country, $city);

            $cart->forceFill([
                'status' => 'new',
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
                    'city' => $city,
                    'zip_code' => $data['zip_code'] ?? $address?->zip_code,
                    'shipping_type' => $shippingType,
                    'wrapping_type' => $wrappingType,
                    'shipping_fee' => $shippingFee,
                ],
            );

            return $cart->fresh(['productCarts.product.category.store', 'productCarts.allocations.store', 'shipping', 'customer.user']);
        }, attempts: 5);

        $this->notificationService->notifyNewOrder($cart);

        return $this->mapOrder($cart);
    }

    private function resolveAddress(Customer $customer, array $data): ?Address
    {
        if (! empty($data['address_id'])) {
            $address = $customer->addresses()->find($data['address_id']);
            if (! $address) {
                throw ValidationException::withMessages([
                    'address_id' => 'Choose a delivery address saved to your account.',
                ]);
            }

            return $address;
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
            ->with(['productCarts.product.category.store', 'productCarts.allocations.store', 'shipping', 'customer.user', 'storeReview'])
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

    private function catalogPrice(Product $product): float
    {
        return (float) ($product->new_price ?? $product->old_price ?? 0);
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
            'images' => $product->productImages
                ->sortBy([['is_primary', 'desc'], ['sort_order', 'asc'], ['id', 'asc']])
                ->map(fn ($image) => ProductImagePath::url($image->image_path))
                ->values()
                ->all(),
            'price' => $this->catalogPrice($product),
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
        $shippingCost = $cart->shipping?->shipping_fee !== null
            ? (float) $cart->shipping->shipping_fee
            : $this->shippingQuoteService->defaultFee(
                ApiPresenter::normalizeShippingType($cart->shipping?->shipping_type),
            );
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
            'store_review' => $cart->storeReview ? [
                'rating' => (int) $cart->storeReview->rate,
                'status' => ReviewVisibility::customerStatus($cart->storeReview),
            ] : null,
            'product_carts' => $cart->productCarts
                ->map(fn (ProductCart $productCart): array => $this->mapProductCart($productCart))
                ->values()
                ->all(),
            'placed_at' => $cart->placed_at,
            'shipped_at' => $cart->shipped_at,
            'created_at' => $cart->created_at,
            'updated_at' => $cart->updated_at,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapProductCart(ProductCart $productCart, ?int $availableQuantity = null): array
    {
        $product = $productCart->product;
        $snapshot = $productCart->product_snapshot;

        $mapped = [
            'id' => $productCart->id,
            'cart_id' => $productCart->cart_id,
            'product_id' => $productCart->product_id,
            'count' => (int) $productCart->count,
            'sum_price' => $productCart->sum_price,
            'product' => $snapshot ?? ($product ? $this->mapCatalogProduct($product) : null),
            'allocations' => $productCart->allocations
                ->map(fn ($allocation): array => [
                    'store_id' => (int) $allocation->store_id,
                    'source_name' => $allocation->store?->name,
                    'quantity' => (int) $allocation->quantity,
                    'stock_type' => $allocation->stock_type,
                ])
                ->values()
                ->all(),
        ];

        if ($availableQuantity !== null) {
            $mapped['available_quantity'] = $availableQuantity;
        }

        if ($productCart->getAttribute('current_unit_price') !== null) {
            $mapped['current_unit_price'] = (float) $productCart->current_unit_price;
            $mapped['current_sum_price'] = (float) $productCart->current_sum_price;
            $mapped['price_changed'] = (bool) $productCart->price_changed;
        }

        return $mapped;
    }

    private function persistProductSnapshots(Cart $cart, float $netMerchandiseTotal): void
    {
        $refundablePrices = $this->orderRefundPriceAllocator->allocate(
            $cart->productCarts->map(fn (ProductCart $line): array => [
                'line_id' => (int) $line->id,
                'quantity' => (int) $line->count,
                'unit_price' => (string) ($line->current_unit_price ?? $line->product?->new_price ?? $line->product?->old_price ?? 0),
            ])->all(),
            (string) $netMerchandiseTotal,
        );

        foreach ($cart->productCarts as $line) {
            $product = $line->product;
            if (! $product) {
                continue;
            }

            $unitPrice = (float) ($line->current_unit_price ?? $product->new_price ?? $product->old_price ?? 0);
            $lineTotal = (float) ($line->current_sum_price ?? round($unitPrice * (int) $line->count, 2));
            ProductCart::query()->whereKey($line->id)->update([
                'sum_price' => $lineTotal,
                'product_snapshot' => [
                    'id' => (int) $product->id,
                    'product_id' => (int) $product->id,
                    'code' => (string) ($product->getAttribute('code') ?? $product->getAttribute('sku') ?? $product->id),
                    'name' => $product->name,
                    'image' => $product->image,
                    'price' => $unitPrice,
                    'refundable_unit_prices' => $refundablePrices[$line->id] ?? [],
                    'old_price' => $product->old_price,
                    'new_price' => $product->new_price,
                    'amount' => (int) $product->amount,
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
                    'store_id' => $product->category?->store_id,
                    'category_id' => $product->category_id,
                    'specifications' => $product->getAttribute('details') ?? $product->getAttribute('specifications'),
                ],
            ]);
        }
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
