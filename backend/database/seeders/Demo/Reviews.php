<?php

namespace Database\Seeders\Demo;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Services\backoffice\BackofficeService;
use App\Services\customers\CustomerReviewService;
use App\Support\ReviewAnalysis;
use Carbon\CarbonImmutable;

/** What customers write about the products they received and about the store, and what the team does with it. */
final class Reviews
{
    /** Stored as the source of the invented emotions, so nobody takes them for an answer of a model. */
    private const ANALYSED_BY = ['analysis_model_id' => 'demo', 'analysis_model_version' => 'written-by-hand'];

    /** @var array{products: array<string, list<array<int|string, mixed>>>, stars_alone: list<int>, store: list<array<int|string, mixed>>} */
    private array $texts;

    public function __construct(private readonly ShopFloor $floor)
    {
        $this->texts = require database_path('demo/reviews.php');
    }

    /** Most customers of a delivered order write something in the days after it. */
    public function mayFollow(Cart $order, Dice $dice): void
    {
        $delivered = $this->floor->calendar->now->setTimestamp(now()->getTimestamp());
        foreach ($order->productCarts()->orderBy('id')->pluck('product_id') as $productId) {
            if ($dice->happens(62)) {
                $this->floor->timeline->at($delivered->addHours($dice->between(20, 90)), fn () => $this->aboutProduct($order, (int) $productId, $dice));
            }
        }
        if ($dice->happens(24)) {
            $this->floor->timeline->at($delivered->addHours($dice->between(3, 60)), fn () => $this->aboutStore($order));
        }
    }

    public function aboutProduct(Cart $order, int $productId, Dice $dice, bool $decide = true): void
    {
        $product = array_search($productId, $this->floor->productIds, true);
        // A product whose texts are used up, or that has none, gets a rating alone.
        $words = array_shift($this->texts['products'][$product]) ?? [$dice->pick($this->texts['stars_alone']), null, []];
        app(CustomerReviewService::class)->submitProductReview(Customer::query()->findOrFail($order->customer_id), $productId, ['rating' => $words[0], 'text' => $words[1]]);
        $review = RateFeedbackProduct::query()->where('product_id', $productId)->where('customer_id', $order->customer_id)->firstOrFail();
        $this->analysed($review, $words[2]);
        if ($decide) {
            $this->decideTomorrow('product', $review->id, $words);
        }
    }

    public function aboutStore(Cart $order, bool $decide = true): void
    {
        $words = array_shift($this->texts['store']);
        if ($words === null) {
            return;
        }
        app(CustomerReviewService::class)->submitStoreFeedback(Customer::query()->findOrFail($order->customer_id), ['order_id' => $order->id, 'rating' => $words[0], 'text' => $words[1]]);
        $review = RateFeedback::query()->where('cart_id', $order->id)->firstOrFail();
        $this->analysed($review, $words[2]);
        if ($decide) {
            $this->decideTomorrow('customer', $review->id, $words);
        }
    }

    /** @param array<string, float> $emotions */
    private function analysed(RateFeedback|RateFeedbackProduct $review, array $emotions): void
    {
        if (ReviewAnalysis::hasText($review)) {
            $review->forceFill([
                'analysis_status' => ReviewAnalysis::ANALYSED, 'analysis_emotions' => $emotions, 'analysed_at' => now(), ...self::ANALYSED_BY,
            ])->save();
        }
    }

    /** @param array<int|string, mixed> $words */
    private function decideTomorrow(string $source, int $review, array $words): void
    {
        $this->floor->timeline->at($this->floor->nextTime(ShopFloor::ONLINE, CarbonImmutable::now()->addHours(10), 0.4), function () use ($source, $review, $words): void {
            $hidden = $words['hidden'] ?? null;
            $office = app(BackofficeService::class);
            $office->updateReviewStatus($source, $review, ['status' => $hidden === null ? 'published' : 'rejected', 'reason' => $hidden], $this->floor->onlineManager());
            if (isset($words['reply'])) {
                $office->setReviewPublicReply($source, $review, $words['reply'], $this->floor->onlineManager());
            }
        });
    }
}
