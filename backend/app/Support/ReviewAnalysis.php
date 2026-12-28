<?php

namespace App\Support;

use App\Jobs\AnalyseReviewEmotions;
use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Services\reviews\ReviewEmotionAnalyser;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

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

    private const PAUSED = 'review-analysis:paused';

    /**
     * @return array{service: string, emotions: list<array{key: string, follow_up: bool}>}
     */
    public static function catalogue(): array
    {
        $followUp = (array) config('review_analysis.follow_up', []);

        return [
            'service' => self::serviceAvailable() ? 'available' : 'unavailable',
            /** @var list<array{key: string, follow_up: bool}> */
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

    /** Whether a model is configured and its no call met an outage in the last minute. */
    public static function serviceAvailable(): bool
    {
        return app(ReviewEmotionAnalyser::class)->available() && ! Cache::has(self::PAUSED);
    }

    /**
     * After an outage, call nothing for a minute: enough for the jobs already queued to pass without
     * a timeout each, and short enough that a network blip hardly shows (ADR 0052).
     */
    public static function pause(): void
    {
        // SQLite only: the cache is a table too (CACHE_STORE), and only in a transaction does the worker leave staff
        // requests alone (PoliteSqliteConnection).
        DB::transaction(fn () => Cache::put(self::PAUSED, true, now()->addMinute()));
    }

    public static function resume(): void
    {
        Cache::forget(self::PAUSED);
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
