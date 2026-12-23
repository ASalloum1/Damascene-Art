<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\SpecialCoupon;
use Symfony\Component\HttpKernel\Exception\HttpException;

class CartPricingService
{
    public function __construct(private readonly ProductService $productService) {}

    /**
     * @return array{
     *     subtotal: float,
     *     shown_subtotal: float,
     *     discounted_total: float,
     *     discount: float,
     *     price_review_required: bool,
     *     price_review_token: string,
     *     order_token: string,
     *     coupon: Coupon|SpecialCoupon|null
     * }
     */
    public function quoteCart(Cart $cart, Customer $customer): array
    {
        return $this->buildQuote($cart, $customer);
    }

    /**
     * The cart as the customer sees it. A sold-out line shows no price, so the totals leave it out (ADR 0056).
     * Checkout refuses the cart while a line is sold out, and a review token given then approves no order.
     */
    public function presentCartQuote(Cart $cart, Customer $customer): Cart
    {
        $quote = $this->buildQuote($cart, $customer);
        $this->productService->presentCartLines($cart->productCarts);
        $cart->forceFill([
            'total_price_before_coupon' => $quote['shown_subtotal'],
            'total_price_after_coupon' => $this->calculateDiscountedTotalFromCoupon($quote['shown_subtotal'], $quote['coupon']),
        ]);
        $cart->setAttribute('price_review_required', $quote['price_review_required']);
        $cart->setAttribute('price_review_token', $quote['price_review_token']);

        return $cart;
    }

    public function recalculateCart(Cart $cart, Customer $customer): Cart
    {
        $quote = $this->buildQuote($cart, $customer);
        $cart->forceFill([
            'total_price_before_coupon' => $quote['subtotal'],
            'total_price_after_coupon' => $quote['discounted_total'],
        ])->save();

        return $cart;
    }

    public function lockCartProducts(Cart $cart): void
    {
        $productCarts = ProductCart::query()
            ->where('cart_id', $cart->id)
            ->orderBy('id')
            ->lockForUpdate()
            ->get();
        $productIds = $productCarts->pluck('product_id')->filter()->unique()->sort()->values();
        $products = $productIds->isEmpty()
            ? collect()
            : Product::query()
                ->with('category')
                ->whereIn('id', $productIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

        foreach ($productCarts as $productCart) {
            $productCart->setRelation('product', $products->get($productCart->product_id));
        }

        $cart->setRelation('productCarts', $productCarts);
    }

    /** @param array<string, mixed> $quote */
    public function assertCurrentPriceReview(array $quote, ?string $reviewToken): void
    {
        if ($reviewToken === null) {
            if ($quote['price_review_required']) {
                throw new HttpException(409, 'Cart prices changed. Review the current prices before confirming.');
            }

            return;
        }

        // An order charges every line, so only a review that showed every price can approve it. The current
        // token of a cart with a sold-out line passes on to the stock check, which refuses it and names the product.
        if (! hash_equals($quote['order_token'], $reviewToken) && ! hash_equals($quote['price_review_token'], $reviewToken)) {
            throw new HttpException(409, 'Cart prices changed. Review the current prices before confirming.');
        }
    }

    public function syncCartTotals(Cart $cart, Customer $customer, float $totalPriceBeforeCoupon): Cart
    {
        $totalPriceBeforeCoupon = round(max(0, $totalPriceBeforeCoupon), 2);
        $coupon = $this->findStoredCouponForCustomer($customer, $cart->coupon_name);

        $cart->forceFill([
            'total_price_before_coupon' => $totalPriceBeforeCoupon,
            'total_price_after_coupon' => $this->calculateDiscountedTotalFromCoupon($totalPriceBeforeCoupon, $coupon),
        ])->save();

        return $cart;
    }

    public function applyCouponToCart(Cart $cart, Coupon|SpecialCoupon $coupon): Cart
    {
        $totalPriceBeforeCoupon = (float) ($cart->total_price_before_coupon ?? 0);

        $cart->forceFill([
            'coupon_name' => $coupon->code,
            'total_price_after_coupon' => $this->calculateDiscountedTotalFromCoupon($totalPriceBeforeCoupon, $coupon),
        ])->save();

        return $cart;
    }

    public function findActiveCouponForCustomer(Customer $customer, string $code): Coupon|SpecialCoupon|null
    {
        $normalizedCode = $this->normalizeCode($code);

        return SpecialCoupon::query()
            ->where('customer_id', $customer->id)
            ->where('code', $normalizedCode)
            ->where('is_active', true)
            ->first()
            ?? Coupon::query()
                ->where('code', $normalizedCode)
                ->where('is_active', true)
                ->first();
    }

    public function findStoredCouponForCustomer(Customer $customer, ?string $code): Coupon|SpecialCoupon|null
    {
        $normalizedCode = $this->normalizeCode($code);

        if ($normalizedCode === null) {
            return null;
        }

        return SpecialCoupon::query()
            ->where('customer_id', $customer->id)
            ->where('code', $normalizedCode)
            ->first()
            ?? Coupon::query()
                ->where('code', $normalizedCode)
                ->first();
    }

    public function calculateDiscountedTotalFromCoupon(float $totalPriceBeforeCoupon, Coupon|SpecialCoupon|null $coupon): float
    {
        $totalPriceBeforeCoupon = round(max(0, $totalPriceBeforeCoupon), 2);

        if (! $coupon) {
            return $totalPriceBeforeCoupon;
        }

        $value = (float) ($coupon->value ?? 0);

        $discountedTotal = match (strtolower((string) $coupon->type)) {
            'percentage' => $totalPriceBeforeCoupon - (($totalPriceBeforeCoupon * $value) / 100),
            'fixed' => $totalPriceBeforeCoupon - $value,
            default => $totalPriceBeforeCoupon,
        };

        return round(max(0, $discountedTotal), 2);
    }

    /**
     * @return array{
     *     subtotal: float,
     *     shown_subtotal: float,
     *     discounted_total: float,
     *     discount: float,
     *     price_review_required: bool,
     *     price_review_token: string,
     *     order_token: string,
     *     coupon: Coupon|SpecialCoupon|null
     * }
     */
    private function buildQuote(Cart $cart, Customer $customer): array
    {
        $cart->loadMissing('productCarts.product');

        $subtotal = 0.0;
        $shownSubtotal = 0.0;
        $priceReviewRequired = false;
        $soldOutLineIds = $this->productService->soldOutLineIds($cart->productCarts);
        $tokenItems = [];

        foreach ($cart->productCarts->sortBy('id') as $productCart) {
            $count = (int) $productCart->count;
            $storedLineTotal = round((float) ($productCart->sum_price ?? 0), 2);
            $product = $productCart->product;
            $unitPrice = $product
                ? (float) ($product->new_price ?? $product->old_price ?? 0)
                : ($count > 0 ? $storedLineTotal / $count : 0);
            $unitPrice = round($unitPrice, 2);
            $currentLineTotal = round($unitPrice * $count, 2);
            $linePriceChanged = ! $product || $currentLineTotal !== $storedLineTotal;
            $soldOut = in_array($productCart->id, $soldOutLineIds, true);
            $subtotal += $currentLineTotal;
            if (! $soldOut) {
                $shownSubtotal += $currentLineTotal;
                $priceReviewRequired = $priceReviewRequired || $linePriceChanged;
            }

            $productCart->setAttribute('current_unit_price', $unitPrice);
            $productCart->setAttribute('current_sum_price', $currentLineTotal);
            $productCart->setAttribute('price_changed', $linePriceChanged);

            $tokenItems[] = [
                'id' => (int) $productCart->id,
                'product_id' => $productCart->product_id ? (int) $productCart->product_id : null,
                'name' => $product?->name,
                'count' => $count,
                'unit_price' => $this->money($unitPrice),
                'line_total' => $this->money($currentLineTotal),
            ];
        }

        $subtotal = round($subtotal, 2);
        $coupon = $this->findStoredCouponForCustomer($customer, $cart->coupon_name);
        $discountedTotal = $this->calculateDiscountedTotalFromCoupon($subtotal, $coupon);
        $discount = round(max(0, $subtotal - $discountedTotal), 2);
        $token = fn (array $hiddenLineIds): string => $this->reviewToken(
            $cart, $customer, $tokenItems, $subtotal, $discount, $discountedTotal, $hiddenLineIds,
        );

        return [
            'subtotal' => $subtotal,
            'shown_subtotal' => round($shownSubtotal, 2),
            'discounted_total' => $discountedTotal,
            'discount' => $discount,
            'price_review_required' => $priceReviewRequired,
            'price_review_token' => $token($soldOutLineIds),
            'order_token' => $token([]),
            'coupon' => $coupon,
        ];
    }

    /**
     * @param  list<array{id: int, product_id: int|null, name: string|null, count: int, unit_price: string, line_total: string}>  $items
     * @param  list<int>  $hiddenLineIds  the sold-out lines, whose prices the customer was not shown
     */
    private function reviewToken(Cart $cart, Customer $customer, array $items, float $subtotal, float $discount, float $discountedTotal, array $hiddenLineIds): string
    {
        $payload = json_encode([
            'cart_id' => (int) $cart->id,
            'customer_id' => (int) $customer->id,
            'pricing_revision' => (int) ($cart->pricing_revision ?? 0),
            'coupon_name' => $cart->coupon_name,
            'items' => $items,
            'hidden_line_ids' => $hiddenLineIds,
            'subtotal' => $this->money($subtotal),
            'discount' => $this->money($discount),
            'discounted_total' => $this->money($discountedTotal),
        ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);

        return hash_hmac('sha256', $payload, (string) config('app.key'));
    }

    private function money(float $amount): string
    {
        return number_format(round($amount, 2), 2, '.', '');
    }

    private function normalizeCode(?string $code): ?string
    {
        if ($code === null) {
            return null;
        }

        $normalizedCode = strtoupper(trim($code));

        return $normalizedCode !== '' ? $normalizedCode : null;
    }
}
