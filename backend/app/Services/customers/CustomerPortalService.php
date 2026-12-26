<?php

namespace App\Services\customers;

use App\Mail\OrderInvoiceMail;
use App\Models\Address;
use App\Models\Cart;
use App\Models\Category;
use App\Models\Customer;
use App\Models\OneTimeLink;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\User;
use App\Services\Auth\CustomerEmailChangeService;
use App\Services\Auth\RevokeUserCredentials;
use App\Services\messaging\FulfillmentStatusAnnouncer;
use App\Services\returns\OrderReturnWindow;
use App\Services\search\ProductSearch;
use App\Services\shared\NotificationService;
use App\Services\shared\OrderRefundPriceAllocator;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use App\Support\DomesticDelivery;
use App\Support\ProductImagePath;
use App\Support\ReviewVisibility;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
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
        private readonly ProductService $productService,
        private readonly CartPricingService $cartPricingService,
        private readonly CartLifecycleService $cartLifecycleService,
        private readonly OrderStockAllocator $orderStockAllocator,
        private readonly OrderRefundPriceAllocator $orderRefundPriceAllocator,
        private readonly ProductShapeRanking $productShapeRanking,
        private readonly OrderTotals $orderTotals,
        private readonly FulfillmentStatusAnnouncer $fulfillmentStatusAnnouncer,
        private readonly CustomerEmailChangeService $emailChange,
        private readonly ProductSearch $productSearch,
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
                'wish_list_count' => $customer->wishLists()
                    ->whereHas('product', fn ($query) => $query->customerVisible())
                    ->count(),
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
     * Saves everything at once except a new email, which waits until the customer confirms it.
     *
     * @param  array<string, mixed>  $data
     * @param  string  $language  of the site the customer is reading, for the email
     * @return array<string, mixed>
     */
    public function updateProfile(Customer $customer, array $data, string $language): array
    {
        return DB::transaction(function () use ($customer, $data, $language): array {
            $user = $customer->user()->lockForUpdate()->firstOrFail();

            $user->forceFill([
                'first_name' => $data['first_name'] ?? $user->first_name,
                'last_name' => $data['last_name'] ?? $user->last_name,
                'phone' => $data['phone'] ?? $user->phone,
                'address' => $data['address'] ?? $user->address,
            ])->save();
            if (isset($data['email']) && ! $user->hasEmail($data['email'])) {
                $this->emailChange->request($user, $data['email'], $language);
            }

            return $this->mapProfile($user->fresh());
        });
    }

    /** @return array<string, mixed> */
    public function cancelEmailChange(Customer $customer): array
    {
        $this->emailChange->cancel($customer->user()->firstOrFail());

        return $this->profile($customer);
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
            ->with(['productCarts.product.category', 'productCarts.allocations.store', 'shipping'])
            ->latest('id')
            ->first();

        $charges = $this->presentedCharges($cart, $customer);
        $productCarts = $cart?->productCarts ?? collect();
        $itemsCount = (int) $productCarts->sum('count');

        return [
            'cart' => $cart,
            ...ApiPresenter::paymentMethod('cash_on_delivery'),
            'count' => $itemsCount,
            'items_count' => $itemsCount,
            'products_count' => $productCarts->count(),
            ...$charges,
            'product_carts' => $productCarts
                ->map(fn (ProductCart $productCart): array => $this->mapProductCart($productCart))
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

        return [
            'destination' => [
                'country' => $address->country,
                'city' => $address->city,
            ],
            'shipping_type' => 'standard',
            ...$this->presentedCharges($cart, $customer),
        ];
    }

    /**
     * The totals and price review the cart and checkout show, zero for a customer without a cart.
     *
     * @return array<string, mixed>
     */
    private function presentedCharges(?Cart $cart, Customer $customer): array
    {
        if ($cart) {
            $this->cartPricingService->presentCartQuote($cart, $customer);
        }
        $subtotal = (float) $cart?->total_price_before_coupon;
        $total = (float) $cart?->total_price_after_coupon;

        return [
            'subtotal' => $subtotal,
            'discount' => round($subtotal - $total, 2),
            'shipping_cost' => 0,
            'wrapping_cost' => 0,
            'total' => $total,
            'price_review_required' => (bool) $cart?->price_review_required,
            /** @var string|null */
            'price_review_token' => $cart?->price_review_token,
        ];
    }

    /** @return Builder<Product> */
    private function shopProducts(): Builder
    {
        return Product::query()
            ->customerVisible()
            ->with(['category', 'productImages'])
            ->withAvg(['rateFeedbackProducts as public_rating' => fn ($reviews) => $reviews->visible()], 'rate');
    }

    /**
     * The products a customer can buy now, or with `$soldOut` the visible ones that are sold out (#375).
     *
     * @return array<string, mixed>
     */
    public function searchProducts(?string $query, ?int $categoryId = null, bool $soldOut = false): array
    {
        $query = $query === null ? null : mb_scrub($query);
        // The search names products and orders them; what a customer may see is decided here.
        $ranks = filled($query) ? array_flip($this->productSearch->ids($query)) : null;
        $products = $this->shopProducts()
            ->when($ranks !== null, fn (Builder $builder) => $builder->whereKey(array_keys((array) $ranks)))
            ->when($categoryId, fn (Builder $builder, int $categoryId) => $builder->where('category_id', $categoryId))
            ->orderBy('id')
            ->get()
            ->sortBy(fn (Product $product): int => $ranks[$product->id] ?? $product->id);

        return [
            'query' => $query,
            'products' => $this->productService->forShop($products, $soldOut)
                ->map(fn (Product $product): array => $this->mapShopProduct($product))
                ->all(),
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function categoryProducts(Category $category): array
    {
        return $this->searchProducts(null, $category->id)['products'];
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
            ->find($productId);

        if (! $product) {
            throw new HttpException(404, 'Product not found.');
        }

        $price = $this->catalogPrice($product);
        $low = $price * (1 - self::SIMILAR_PRICE_BAND);
        $high = $price * (1 + self::SIMILAR_PRICE_BAND);
        $shapeRanks = array_flip($this->productShapeRanking->rankedIds($product) ?? []);

        $candidates = $this->shopProducts()
            ->whereKeyNot($product->id)
            ->where(function ($query) use ($product, $low, $high, $shapeRanks): void {
                $query
                    ->whereIn('id', array_keys($shapeRanks))
                    // A product with no category shares none, so it skips this step (ADR 0032).
                    ->when($product->category_id !== null, fn ($query) => $query->orWhere('category_id', $product->category_id))
                    // Connection::bindValues binds floats as PDO::PARAM_STR, and in SQLite a COALESCE() result has no
                    // affinity to turn that text back into a number before comparing (sqlite.org/datatype3.html, 4.2).
                    ->orWhereRaw('COALESCE(new_price, old_price, 0) BETWEEN CAST(? AS DECIMAL(12, 2)) AND CAST(? AS DECIMAL(12, 2))', [$low, $high]);
            })
            ->get();

        return $this->productService->forShop($candidates)
            ->sortBy([
                fn (Product $a, Product $b): int => ($shapeRanks[$a->id] ?? PHP_INT_MAX) <=> ($shapeRanks[$b->id] ?? PHP_INT_MAX),
                fn (Product $a, Product $b): int => $this->sharesCategory($b, $product) <=> $this->sharesCategory($a, $product),
                fn (Product $a, Product $b): int => abs($this->catalogPrice($a) - $price) <=> abs($this->catalogPrice($b) - $price),
                fn (Product $a, Product $b): int => $a->id <=> $b->id,
            ])
            ->take(self::SIMILAR_LIMIT)
            ->map(fn (Product $candidate): array => $this->mapShopProduct($candidate))
            ->values()
            ->all();
    }

    private function sharesCategory(Product $candidate, Product $product): bool
    {
        return $product->category_id !== null && $candidate->category_id === $product->category_id;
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

        return $this->mapOrder($cart);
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
            $this->productService->assertCartLimits($cart->productCarts);
            $quote = $this->cartPricingService->quoteCart($cart, $customer);
            $this->cartPricingService->assertCurrentPriceReview(
                $quote,
                isset($data['price_review_token']) ? (string) $data['price_review_token'] : null,
            );

            $allocations = $this->orderStockAllocator->allocate($cart);
            $this->persistProductSnapshots($cart, $quote['discounted_total']);

            // Legacy amount or stock rows alike: each product taken is checked once (ADR 0043).
            foreach (collect($allocations)->pluck('product_cart_id')->unique() as $productCartId) {
                $line = $cart->productCarts->firstWhere('id', $productCartId);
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

            $cart->forceFill([
                'status' => 'new',
                'payment_method' => $data['payment_method'],
                'secondary_phone' => $data['phone'] ?? $user->phone,
                'note' => $data['note'] ?? $cart->note,
                'placed_at' => now(),
                'language' => $data['language'] ?? null,
            ])->save();

            $cart->forceFill([
                'order_number' => ApiPresenter::orderNumber($cart),
            ])->save();

            Shipping::query()->updateOrCreate(
                ['cart_id' => $cart->id],
                [
                    'recipient_name' => trim(($data['first_name'] ?? $user->first_name).' '.($data['last_name'] ?? $user->last_name)),
                    'recipient_phone' => $data['phone'] ?? $user->phone,
                    'country' => isset($data['address_id']) ? $address->country : ($data['country'] ?? $address?->country),
                    'street' => $data['street'] ?? $address?->street,
                    'city' => $data['city'] ?? $address?->city,
                    'zip_code' => $data['zip_code'] ?? $address?->zip_code,
                    'shipping_type' => 'standard',
                    'wrapping_type' => null,
                    'shipping_fee' => null,
                ],
            );

            $placed = $cart->fresh(['productCarts.product.category', 'productCarts.allocations.store', 'shipping', 'customer.user']);
            Mail::send(new OrderInvoiceMail($placed));

            return $placed;
        }, attempts: 5);

        $this->notificationService->notifyNewOrder($cart);
        // 16.19: a new fulfillment task shows on the source's open task page without a refresh.
        if ($cart->productCarts->contains(fn ($line): bool => $line->allocations->isNotEmpty())) {
            // After the commit of the whole request: Reverb can be slow, and nobody else can write until then (ADR 0054).
            DB::afterCommit(fn () => $this->fulfillmentStatusAnnouncer->announce($cart->id, 'CustomerPortalService.checkout'));
        }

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

    /**
     * Sends the invoice of the customer's own order again (#382).
     *
     * @return string the address it goes to: the account's address of now
     */
    public function resendInvoice(Customer $customer, int $cartId): string
    {
        $order = $this->findOrderForCustomer($customer, $cartId);
        if (ApiPresenter::normalizeOrderStatus($order->status) === 'cancelled') {
            abort(response()->json(['code' => 'order_cancelled', 'message' => 'This order was cancelled, so it has no invoice to send.'], 409));
        }

        if (! $this->countInvoiceResend($order->id)) {
            abort(response()->json(['code' => 'invoice_resend_limit', 'message' => 'The invoice of this order was sent again as often as one day allows. Try again tomorrow.'], 429));
        }

        Mail::send((new OrderInvoiceMail($order))->afterCommit());

        return $order->customer->user->email;
    }

    /**
     * Takes one of the order's resends of today, a calendar day in site time. The database decides
     * in the update itself, so two clicks at once cannot pass the limit. Written without the model:
     * `updated_at` dates the delivery of older orders (OrderReturnWindow).
     */
    private function countInvoiceResend(int $orderId): bool
    {
        $today = BusinessDay::today()->date();
        $order = DB::table('carts')->where('id', $orderId);
        (clone $order)->where(fn ($query) => $query->whereNull('invoice_resent_on')->orWhere('invoice_resent_on', '!=', $today))
            ->update(['invoice_resent_on' => $today, 'invoice_resends' => 0]);

        return (clone $order)->where('invoice_resends', '<', config('mail.invoice_resends_per_day'))->increment('invoice_resends') === 1;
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
            ->with(['productCarts.product.category', 'productCarts.allocations.store', 'productCarts.returnAcceptances', 'shipping', 'customer.user', 'storeReview'])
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
            'pending_email' => OneTimeLink::pendingEmail($user),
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

    /** @return array<string, mixed> */
    private function mapShopProduct(Product $product): array
    {
        return [
            ...$this->mapCatalogProduct($product),
            'average_rate' => $product->public_rating === null ? null : (float) $product->public_rating,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapCatalogProduct(Product $product): array
    {
        return [
            'id' => $product->id,
            'name' => $product->name,
            'english_name' => $product->english_name,
            'details' => $product->details,
            'details_en' => $product->details_en,
            'image' => $product->image,
            'images' => $product->productImages
                ->sortBy([['is_primary', 'desc'], ['sort_order', 'asc'], ['id', 'asc']])
                ->map(fn ($image) => ProductImagePath::url($image->image_path))
                ->values()
                ->all(),
            'price' => $this->catalogPrice($product),
            'old_price' => $product->old_price,
            'new_price' => $product->new_price,
            'in_stock' => $product->in_stock,
            'status' => ApiPresenter::normalizeProductStatus($product->status),
            'status_label' => ApiPresenter::productStatusLabel($product->status),
            'average_rate' => $product->average_rate,
            'category' => $product->category ? [
                'id' => $product->category->id,
                'name' => $product->category->name,
                'english_name' => $product->category->english_name,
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
        $totals = $this->orderTotals->forCart($cart);
        $status = ApiPresenter::normalizeOrderStatus($cart->status);
        $shipping = ApiPresenter::mapShipping($cart->shipping);
        if ($shipping !== null) {
            if (! in_array($status, ['shipped', 'completed', 'returned'], true)) {
                $shipping['agreed_shipping_price'] = null;
            }
            $shipping['pay_courier_separately'] = $shipping['agreed_shipping_price'] !== null && $shipping['shipping_fee'] === null;
        }

        return [
            'id' => $cart->id,
            'order_number' => ApiPresenter::orderNumber($cart),
            'status' => $status,
            'status_label' => ApiPresenter::orderStatusLabel($cart->status),
            ...ApiPresenter::paymentMethod($cart->payment_method),
            'coupon_name' => $cart->coupon_name,
            'feedback' => $cart->feedback,
            'rate' => $cart->rate,
            'note' => $cart->note,
            'secondary_phone' => $cart->secondary_phone,
            'items_count' => (int) $cart->productCarts->sum('count'),
            'products_count' => $cart->productCarts->count(),
            ...$totals,
            'total_price_before_coupon' => $cart->total_price_before_coupon,
            'total_price_after_coupon' => $cart->total_price_after_coupon,
            'customer' => $cart->customer?->user ? $this->mapProfile($cart->customer->user) : null,
            'shipping' => $shipping,
            'is_domestic' => DomesticDelivery::includes($cart),
            'store_review' => $cart->storeReview ? [
                'rating' => (int) $cart->storeReview->rate,
                'status' => ReviewVisibility::customerStatus($cart->storeReview),
            ] : null,
            'product_carts' => $cart->productCarts
                ->map(fn (ProductCart $productCart): array => [
                    ...$this->mapProductCart($productCart),
                    'returned_ordinals' => $productCart->returnedOrdinals(),
                ])
                ->values()
                ->all(),
            'placed_at' => $cart->placed_at,
            'shipped_at' => $cart->shipped_at,
            // #297: legacy deliveries keep no date for the customer; their window still runs from the last update.
            'delivered_at' => $cart->completed_at,
            'return_window' => OrderReturnWindow::summary($cart),
            'tracking_steps' => ApiPresenter::trackingSteps($cart),
            'created_at' => $cart->created_at,
            'updated_at' => $cart->updated_at,
        ];
    }

    /**
     * `product` is as it was sold (an older order saved fewer fields) or, without a saved copy, as it is now.
     *
     * @return array<string, mixed>
     *
     * @scramble-return array{
     *     id: int, cart_id: int, product_id: int|null, count: int, sum_price: float|null,
     *     product: array{
     *         id?: int, product_id?: int, code?: string|null, name?: string|null, english_name?: string|null, image?: string|null, price?: float|string,
     *         refundable_unit_prices?: list<string>, old_price?: float|null, new_price?: float|null, status?: string, status_label?: string,
     *         average_rate?: float|null, category?: array{id: int, name: string}|string|null, category_id?: int|null, specifications?: string|null,
     *     }|array{
     *         id: int, name: string, english_name: string|null, details: string|null, details_en: string|null, image: string|null, images: list<string>,
     *         price: float, old_price: float|null, new_price: float|null, in_stock: bool|null, status: string, status_label: string,
     *         average_rate: float|null, category: array{id: int, name: string, english_name: string|null}|null,
     *         created_at: string, updated_at: string,
     *     }|null,
     *     allocations: list<array{store_id: int, source_name: string|null, quantity: int, stock_type: string}>,
     *     in_stock?: bool, quantity_available?: bool, max_quantity?: int, customer_visible?: bool,
     *     current_unit_price?: float, current_sum_price?: float, price_changed?: bool,
     * }
     */
    private function mapProductCart(ProductCart $productCart): array
    {
        $product = $productCart->product;
        $snapshot = $productCart->product_snapshot;

        $mapped = [
            'id' => $productCart->id,
            'cart_id' => $productCart->cart_id,
            'product_id' => $productCart->product_id,
            'count' => (int) $productCart->count,
            'sum_price' => $productCart->sum_price,
            // A saved line may name its supplying branch for staff; customers never see it (#322).
            'product' => is_array($snapshot)
                ? Arr::except($snapshot, ['store', 'store_id', 'amount'])
                : ($product ? $this->mapCatalogProduct($product) : null),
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

        if ($productCart->getAttribute('max_quantity') !== null) {
            $mapped += $productCart->only(['in_stock', 'quantity_available', 'max_quantity', 'customer_visible']);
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
                    'english_name' => $product->english_name,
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
                    'category_id' => $product->category_id,
                    'specifications' => $product->getAttribute('details') ?? $product->getAttribute('specifications'),
                ],
            ]);
        }
    }
}
