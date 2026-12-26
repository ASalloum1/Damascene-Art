<?php

namespace App\Services\customers;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Models\ReviewModerationEvent;
use App\Support\ApiPresenter;
use App\Support\ProductImagePath;
use App\Support\ReviewAnalysis;
use App\Support\ReviewVisibility;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Reviews as customers see and send them (ADR 0031).
 */
class CustomerReviewService
{
    /** Newest reviews a product page lists, per star filter; the summary still counts every visible review. */
    private const PRODUCT_PAGE_LIMIT = 50;

    /** An order delivered longer ago than this no longer prompts for a store rating. */
    public const STORE_PROMPT_DAYS = 30;

    private const HOME_HIGHLIGHTS_LIMIT = 3;

    /**
     * `$rating` lists only the reviews with that many stars; the summary covers them all.
     *
     * @return array{summary: array<string, mixed>, reviews: list<array<string, mixed>>}
     */
    public function productReviews(int $productId, ?int $rating = null): array
    {
        $product = $this->visibleProduct($productId);
        $reviews = RateFeedbackProduct::query()
            ->where('product_id', $product->id)
            ->visible()
            ->with('customer.user')
            ->newestFirst()
            ->get();

        return [
            'summary' => $this->summary($reviews),
            'reviews' => $reviews
                ->when($rating !== null, fn ($listed) => $listed->filter(fn (RateFeedbackProduct $review): bool => $this->rating($review) === $rating))
                ->take(self::PRODUCT_PAGE_LIMIT)
                ->map(fn (RateFeedbackProduct $review): array => [
                    'author' => $this->publicAuthor($review),
                    'rating' => $this->rating($review),
                    'text' => $review->feedback,
                    'submitted_at' => ReviewVisibility::submittedAt($review)?->toIso8601String(),
                    'reply' => $this->publicReply($review),
                ])
                ->values()
                ->all(),
        ];
    }

    /**
     * @return array{eligible: bool, review: array<string, mixed>|null}
     */
    public function myProductReview(Customer $customer, int $productId): array
    {
        $product = $this->visibleProduct($productId);
        $review = $this->customerProductReview($customer, $product->id);

        return [
            'eligible' => $this->receivedProduct($customer, $product->id),
            'review' => $review ? $this->ownReview($review) : null,
        ];
    }

    /**
     * Sending again edits the customer's one review and sends it back to moderation.
     *
     * @param  array{rating: int|string, text?: string|null}  $data
     * @return array{review: array<string, mixed>, created: bool}
     */
    public function submitProductReview(Customer $customer, int $productId, array $data): array
    {
        $product = $this->visibleProduct($productId);

        if (! $this->receivedProduct($customer, $product->id)) {
            throw new HttpException(403, 'Only customers who received this product can review it.');
        }

        return DB::transaction(function () use ($customer, $product, $data): array {
            // A first review has no row to lock yet, so two requests would both insert one; the customer row
            // serializes them, the way submitStoreFeedback locks the order.
            Customer::query()->whereKey($customer->id)->lockForUpdate()->first();
            // The review row is locked too, so a staff decision made meanwhile cannot slip between read and write.
            $review = $this->customerProductReview($customer, $product->id, lock: true);
            $attributes = [
                'rate' => (int) $data['rating'],
                'feedback' => $this->text($data['text'] ?? null),
                ...$this->backToModeration(),
            ];

            if ($review) {
                $review->update($attributes);
                ReviewModerationEvent::record($review, 'customer_edit', $customer->user_id);
                // A changed text waits for a new analysis (ADR 0033); the job runs after this commits.
                ReviewAnalysis::queue($review);

                return ['review' => $this->ownReview($review), 'created' => false];
            }

            $review = RateFeedbackProduct::query()->create([
                'product_id' => $product->id,
                'customer_id' => $customer->id,
                ...$attributes,
            ]);
            ReviewAnalysis::queue($review);

            return ['review' => $this->ownReview($review), 'created' => true];
        });
    }

    /**
     * @return array{order: array{id: int, order_number: string, delivered_at: string|null}|null}
     */
    public function pendingStoreFeedback(Customer $customer): array
    {
        $order = $this->receivedOrders($customer)
            ->whereDoesntHave('storeReview')
            ->where('updated_at', '>=', now()->subDays(self::STORE_PROMPT_DAYS))
            ->latest('updated_at')
            ->latest('id')
            ->first();

        return [
            'order' => $order ? [
                'id' => $order->id,
                'order_number' => ApiPresenter::orderNumber($order),
                // The feedback prompt uses the same last update as its eligibility window.
                'delivered_at' => $order->updated_at?->toIso8601String(),
            ] : null,
        ];
    }

    /** Whether the customer can still rate the store for this order; the email that asks for it checks this too (#382). */
    public function canRateStore(Customer $customer, int $orderId): bool
    {
        return $this->rateableOrder($customer, $orderId) !== null;
    }

    /**
     * @param  array{order_id: int|string, rating: int|string, text?: string|null}  $data
     * @return array<string, mixed>
     */
    public function submitStoreFeedback(Customer $customer, array $data): array
    {
        return DB::transaction(function () use ($customer, $data): array {
            $order = $this->rateableOrder($customer, (int) $data['order_id'], lock: true);

            if (! $order) {
                throw ValidationException::withMessages([
                    'order_id' => 'This order cannot be rated: it is not a received order of yours, or it is already rated.',
                ]);
            }

            $review = RateFeedback::query()->create([
                'customer_id' => $customer->id,
                'cart_id' => $order->id,
                'rate' => (int) $data['rating'],
                'feedback' => $this->text($data['text'] ?? null),
                ...$this->backToModeration(),
            ]);
            ReviewAnalysis::queue($review);

            return $this->ownReview($review);
        });
    }

    /**
     * @return list<array{author: string|null, rating: int, text: string, submitted_at: string|null}>
     */
    public function storeHighlights(): array
    {
        return RateFeedback::query()
            ->visible()
            ->whereNotNull('feedback')
            ->whereRaw("TRIM(feedback) != ''")
            ->with('customer.user')
            ->newestFirst()
            ->limit(self::HOME_HIGHLIGHTS_LIMIT)
            ->get()
            ->map(fn (RateFeedback $review): array => [
                'author' => $this->publicAuthor($review),
                'rating' => $this->rating($review),
                'text' => $review->feedback,
                'submitted_at' => ReviewVisibility::submittedAt($review)?->toIso8601String(),
            ])
            ->values()
            ->all();
    }

    /**
     * Everything this customer wrote, with the status only they see.
     *
     * @return array{product_reviews: list<array<string, mixed>>, store_reviews: list<array<string, mixed>>}
     */
    public function myReviews(Customer $customer): array
    {
        $productReviews = RateFeedbackProduct::query()
            ->where('customer_id', $customer->id)
            ->with('product.productImages')
            ->newestFirst()
            ->get();
        $storeReviews = RateFeedback::query()
            ->where('customer_id', $customer->id)
            ->with('cart')
            ->newestFirst()
            ->get();

        return [
            'product_reviews' => $productReviews
                ->map(fn (RateFeedbackProduct $review): array => [
                    'product' => $review->product ? [
                        'id' => $review->product->id,
                        'name' => $review->product->name,
                        'image' => $this->productImage($review->product),
                    ] : null,
                    ...$this->ownReview($review),
                ])
                ->values()
                ->all(),
            'store_reviews' => $storeReviews
                ->map(fn (RateFeedback $review): array => [
                    'order' => $review->cart ? [
                        'id' => $review->cart->id,
                        'order_number' => ApiPresenter::orderNumber($review->cart),
                    ] : null,
                    ...$this->ownReview($review),
                ])
                ->values()
                ->all(),
        ];
    }

    /** A received order of this customer that has no store rating yet, however long ago it was delivered. */
    private function rateableOrder(Customer $customer, int $orderId, bool $lock = false): ?Cart
    {
        $order = $this->receivedOrders($customer)
            ->whereKey($orderId)
            ->when($lock, fn ($query) => $query->lockForUpdate())
            ->first();

        return $order?->storeReview()->exists() ? null : $order;
    }

    /**
     * @return Builder<Cart>
     */
    private function receivedOrders(Customer $customer): Builder
    {
        // A returned order was delivered first, so its customer received it (ADR 0031).
        return Cart::query()
            ->where('customer_id', $customer->id)
            ->whereIn('status', ApiPresenter::orderStatusAliases(['completed', 'returned']));
    }

    private function visibleProduct(int $productId): Product
    {
        $product = Product::query()
            ->customerVisible()
            ->find($productId);

        if (! $product) {
            throw new HttpException(404, 'Product not found.');
        }

        return $product;
    }

    private function receivedProduct(Customer $customer, int $productId): bool
    {
        return $this->receivedOrders($customer)
            ->whereHas('productCarts', fn ($items) => $items->where('product_id', $productId))
            ->exists();
    }

    private function customerProductReview(Customer $customer, int $productId, bool $lock = false): ?RateFeedbackProduct
    {
        return RateFeedbackProduct::query()
            ->where('customer_id', $customer->id)
            ->where('product_id', $productId)
            ->when($lock, fn ($query) => $query->lockForUpdate())
            ->latest('id')
            ->first();
    }

    /**
     * @return array<string, mixed>
     */
    private function backToModeration(): array
    {
        return [
            'status' => 'pending',
            'submitted_at' => now(),
            'moderation_reason' => null,
            'moderated_at' => null,
            'moderated_by' => null,
        ];
    }

    /**
     * @param  Collection<int, Model>  $reviews
     * @return array{average: float|null, count: int, distribution: array<string, int>}
     */
    private function summary(Collection $reviews): array
    {
        $ratings = $reviews->map(fn (Model $review): int => $this->rating($review));
        $distribution = [];

        foreach ([5, 4, 3, 2, 1] as $stars) {
            $distribution[(string) $stars] = $ratings->filter(fn (int $rating): bool => $rating === $stars)->count();
        }

        return [
            'average' => $ratings->isEmpty() ? null : round($ratings->avg(), 1),
            'count' => $ratings->count(),
            /** @var array<string, int> */
            'distribution' => $distribution,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function ownReview(Model $review): array
    {
        $status = ReviewVisibility::customerStatus($review);

        return [
            'rating' => $this->rating($review),
            'text' => $review->feedback,
            'status' => $status,
            'hidden_reason' => $status === 'hidden' ? $review->moderation_reason : null,
            'submitted_at' => ReviewVisibility::submittedAt($review)?->toIso8601String(),
            // A reply written before the review was hidden stays with staff (ADR 0031).
            'reply' => $status === 'hidden' ? null : $this->publicReply($review),
        ];
    }

    /**
     * @return array{text: string, replied_at: string|null}|null
     */
    private function publicReply(Model $review): ?array
    {
        if (blank($review->public_reply)) {
            return null;
        }

        return [
            'text' => $review->public_reply,
            'replied_at' => $review->public_reply_at?->toIso8601String(),
        ];
    }

    private function publicAuthor(Model $review): ?string
    {
        $user = $review->customer?->user;
        $first = trim((string) $user?->first_name);

        if ($first === '') {
            return null;
        }

        $last = trim((string) $user->last_name);

        return $last === '' ? $first : $first.' '.mb_substr($last, 0, 1).'.';
    }

    private function productImage(Product $product): ?string
    {
        $primary = $product->productImages
            ->sortBy([['is_primary', 'desc'], ['sort_order', 'asc'], ['id', 'asc']])
            ->first();

        return $primary ? ProductImagePath::url($primary->image_path) : $product->image;
    }

    private function rating(Model $review): int
    {
        return max(1, min(5, (int) $review->rate));
    }

    private function text(?string $text): ?string
    {
        $text = trim((string) $text);

        return $text === '' ? null : $text;
    }
}
