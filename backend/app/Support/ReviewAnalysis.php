<?php

namespace App\Support;

use App\Jobs\AnalyseReviewEmotions;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Services\reviews\ReviewEmotionAnalyser;

/**
 * Review emotion analysis as staff see it (ADR 0033): the emotion catalogue with
 * the follow-up flags, and each review's stored result. Only the Admin's and the
 * online manager's review responses carry either; customers' never do.
 */
final class ReviewAnalysis
{
    public const PENDING = 'pending';

    public const ANALYSED = 'analysed';

    public const NO_TEXT = 'no_text';

    /**
     * @return array{service: string, emotions: list<array{key: string, follow_up: bool}>}
     */
    public static function catalogue(): array
    {
        $followUp = (array) config('review_analysis.follow_up', []);

        return [
            'service' => app(ReviewEmotionAnalyser::class)->available() ? 'available' : 'unavailable',
            'emotions' => array_map(
                fn (string $key): array => ['key' => $key, 'follow_up' => in_array($key, $followUp, true)],
                array_values((array) config('review_analysis.emotions', [])),
            ),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function present(RateFeedback|RateFeedbackProduct $review): array
    {
        if (! self::hasText($review)) {
            return ['status' => self::NO_TEXT];
        }

        if ($review->analysis_status !== self::ANALYSED) {
            return ['status' => self::PENDING];
        }

        $emotions = collect($review->analysis_emotions ?? [])
            ->map(fn ($probability, $key): array => ['key' => (string) $key, 'probability' => (float) $probability])
            ->sortByDesc('probability')
            ->values()
            ->all();

        return [
            'status' => self::ANALYSED,
            'emotions' => $emotions,
            'model' => ['id' => $review->analysis_model_id, 'version' => $review->analysis_model_version],
            'analysed_at' => $review->analysed_at?->toIso8601String(),
        ];
    }

    public static function hasText(RateFeedback|RateFeedbackProduct $review): bool
    {
        return trim((string) $review->feedback) !== '';
    }

    /** Queue a review that waits for analysis; the job runs once the save is committed. */
    public static function queue(RateFeedback|RateFeedbackProduct $review): void
    {
        if ($review->analysis_status === self::PENDING && self::hasText($review)) {
            $job = AnalyseReviewEmotions::dispatch($review)->afterCommit();
            // A synchronous default must never put a paid Jev call on the customer's request.
            if (config('queue.default') === 'sync' && filled(config('services.typesafe.api_key'))) {
                $job->onConnection('database');
            }
        }
    }
}
