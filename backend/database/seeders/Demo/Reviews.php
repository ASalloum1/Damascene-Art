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
use Closure;

/** What customers write about the products they received and about the store, and what the team does with it. */
final class Reviews
{
    /** Stored as the source of the invented emotions, so nobody takes them for an answer of a model. */
    private const ANALYSED_BY = ['analysis_model_id' => 'demo', 'analysis_model_version' => 'written-by-hand'];

    /** Of a hundred delivered orders, how many bring a review of the store: the written ones last until today. */
    private const ABOUT_THE_STORE = 12;

    /** Of a hundred delivered products, how many are reviewed. */
    private const ABOUT_THE_PRODUCT = 45;

    /** @var array{products: array<string, list<array<int|string, mixed>>>, stars_alone: list<int>, store: list<array<int|string, mixed>>, scenes: array<string, array<int|string, mixed>>} */
    private array $texts;

    public function __construct(private readonly ShopFloor $floor)
    {
        $this->texts = require database_path('demo/reviews.php');
    }

    /** Many customers of a delivered order write something in the days after it. */
    public function mayFollow(Cart $order, Dice $dice): void
    {
        $today = $this->floor->calendar->dayPlayed();
        $later = fn (): CarbonImmutable => $this->floor->calendar->during($today->addDays($dice->between(1, 4)), $dice->share(), ShopCalendar::ONLINE_HOURS);
        foreach ($order->productCarts()->orderBy('id')->pluck('product_id') as $productId) {
            if ($dice->happens(self::ABOUT_THE_PRODUCT)) {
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
        if (isset($words['edited'])) {
            $this->floor->timeline->at(CarbonImmutable::now()->addDays(3), fn () => $this->aboutProduct($order, $productId, $words['edited']));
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
        $this->after(10, 0.4, function () use ($source, $review, $words): void {
            $this->decide($source, $review, isset($words['hidden']) ? 'rejected' : 'published', $words['hidden'] ?? null);
            if (isset($words['reply'])) {
                $this->reply($source, $review, $words['reply']);
            }
            if (array_key_exists('reply_then', $words)) {
                $this->after(60, 0.6, fn () => $this->reply($source, $review, $words['reply_then']));
            }
            if (isset($words['hidden_later'])) {
                // Somebody tells the team, who takes it back to look at it again.
                $this->after(48, 0.3, fn () => $this->decide($source, $review, 'pending'));
                $this->after(72, 0.5, fn () => $this->decide($source, $review, 'rejected', $words['hidden_later']));
            }
        });
    }

    private function decide(string $source, int $review, string $status, ?string $reason = null): void
    {
        app(BackofficeService::class)->updateReviewStatus($source, $review, ['status' => $status, 'reason' => $reason], $this->floor->onlineManager());
    }

    private function reply(string $source, int $review, ?string $text): void
    {
        $about = $source === 'product' ? RateFeedbackProduct::query() : RateFeedback::query();
        $text = $text === null ? null : $this->floor->wordsFor($about->findOrFail($review)->customer->user, $text);
        app(BackofficeService::class)->setReviewPublicReply($source, $review, $text, $this->floor->onlineManager());
    }

    /** On the first working day of the online store after this many hours. */
    private function after(int $hours, float $share, Closure $event): void
    {
        $this->floor->timeline->at($this->floor->nextTime(ShopFloor::ONLINE, CarbonImmutable::now()->addHours($hours), $share), $event);
    }
}
