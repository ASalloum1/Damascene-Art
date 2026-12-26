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

    /** Of a hundred delivered orders, how many bring a review of the store: the written ones last until today. */
    private const ABOUT_THE_STORE = 14;

    /** @var array{products: array<string, list<array<int|string, mixed>>>, stars_alone: list<int>, store: list<array<int|string, mixed>>, scenes: array<string, array<int|string, mixed>>} */
    private array $texts;

    public function __construct(private readonly ShopFloor $floor)
    {
        $this->texts = require database_path('demo/reviews.php');
    }

    /** Most customers of a delivered order write something in the days after it. */
    public function mayFollow(Cart $order, Dice $dice): void
    {
        $today = CarbonImmutable::now($this->floor->calendar->now->timezone)->startOfDay();
        $later = fn (): CarbonImmutable => $this->floor->calendar->during($today->addDays($dice->between(1, 4)), $dice->share(), ShopCalendar::ONLINE_HOURS);
        foreach ($order->productCarts()->orderBy('id')->pluck('product_id') as $productId) {
            if ($dice->happens(62)) {
                $this->floor->timeline->at($later(), fn () => $this->aboutProduct($order, (int) $productId, $this->wordsAbout((int) $productId, $dice)));
            }
        }
        if ($dice->happens(self::ABOUT_THE_STORE)) {
            $this->floor->timeline->at($later(), fn () => $this->aboutStore($order, array_shift($this->texts['store'])));
        }
    }

    /** @return array<int|string, mixed> the words of a written scene */
    public function scene(string $name): array
    {
        return $this->texts['scenes'][$name];
    }

    /** @return array<int|string, mixed> a product whose texts are used up, or that has none, gets a rating alone */
    private function wordsAbout(int $productId, Dice $dice): array
    {
        $texts = &$this->texts['products'][array_search($productId, $this->floor->productIds, true)];
        $texts ??= [];

        return array_shift($texts) ?? [$dice->pick($this->texts['stars_alone']), null, []];
    }

    /** @param array<int|string, mixed> $words */
    public function aboutProduct(Cart $order, int $productId, array $words, bool $decide = true): void
    {
        app(CustomerReviewService::class)->submitProductReview(Customer::query()->findOrFail($order->customer_id), $productId, ['rating' => $words[0], 'text' => $words[1]]);
        $review = RateFeedbackProduct::query()->where('product_id', $productId)->where('customer_id', $order->customer_id)->firstOrFail();
        $this->analysed($review, $words[2]);
        if ($decide) {
            $this->decideTomorrow('product', $review->id, $words);
        }
    }

    /** @param array<int|string, mixed>|null $words null when the texts about the store are used up */
    public function aboutStore(Cart $order, ?array $words, bool $decide = true): void
    {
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
