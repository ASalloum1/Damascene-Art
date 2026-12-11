<?php

namespace App\Jobs;

use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Services\reviews\ReviewAnalysisUnavailable;
use App\Services\reviews\ReviewEmotionAnalyser;
use App\Support\ReviewAnalysis;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Sends one saved review's text to the analyser and stores the active emotions (ADR 0033).
 * It never fails: a review the analyser cannot answer for stays pending analysis, and
 * `reviews:analyse-pending` queues it again.
 */
class AnalyseReviewEmotions implements ShouldQueue
{
    use Queueable;
    use SerializesModels;

    public int $tries = 1;

    /** A review deleted before the job ran needs no analysis. */
    public bool $deleteWhenMissingModels = true;

    public function __construct(public RateFeedback|RateFeedbackProduct $review) {}

    public function handle(ReviewEmotionAnalyser $analyser): void
    {
        $review = $this->review;
        $text = trim((string) $review->feedback);

        if ($review->analysis_status !== ReviewAnalysis::PENDING || $text === '' || ! $analyser->available()) {
            return;
        }

        try {
            $result = $analyser->analyse($text);
        } catch (ReviewAnalysisUnavailable) {
            return;
        } catch (Throwable $error) {
            Log::warning('AnalyseReviewEmotions: the analyser failed; the review stays pending analysis.', [
                'review_type' => $review instanceof RateFeedbackProduct ? 'product' : 'store',
                'review_id' => $review->getKey(),
                'error' => $error::class,
            ]);

            return;
        }

        DB::transaction(function () use ($review, $text, $result): void {
            $current = $review->newQuery()->whereKey($review->getKey())->lockForUpdate()->first();

            // An edit made meanwhile queued its own analysis; this result belongs to the old text.
            if (! $current || trim((string) $current->feedback) !== $text || $current->analysis_status !== ReviewAnalysis::PENDING) {
                return;
            }

            $current->forceFill([
                'analysis_status' => ReviewAnalysis::ANALYSED,
                'analysis_emotions' => array_map('floatval', $result->emotions),
                'analysis_model_id' => $result->modelId,
                'analysis_model_version' => $result->modelVersion,
                'analysed_at' => now(),
            ])->save();
        });
    }
}
