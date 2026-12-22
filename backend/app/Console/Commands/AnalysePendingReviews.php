<?php

namespace App\Console\Commands;

use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Services\reviews\ReviewEmotionAnalyser;
use App\Support\ReviewAnalysis;
use Illuminate\Console\Command;

/**
 * Queues every text review still pending analysis (ADRs 0033 and 0052): the ones saved
 * before the key was set or while the analyser was down. It runs hourly and lifts the
 * pause an outage left, so the first job asks the service again.
 */
class AnalysePendingReviews extends Command
{
    protected $signature = 'reviews:analyse-pending';

    protected $description = 'Queue every product review and store rating with text that still waits for emotion analysis';

    public function handle(ReviewEmotionAnalyser $analyser): int
    {
        if (! $analyser->available()) {
            $this->warn('No review emotion model answers yet, so the queued reviews stay pending analysis.');
        }

        ReviewAnalysis::resume();

        $queued = 0;
        foreach ([RateFeedbackProduct::class, RateFeedback::class] as $model) {
            $model::query()
                ->where('analysis_status', ReviewAnalysis::PENDING)
                ->eachById(function (RateFeedback|RateFeedbackProduct $review) use (&$queued): void {
                    ReviewAnalysis::queue($review);
                    $queued++;
                });
        }

        $this->info("Queued {$queued} reviews for emotion analysis.");

        return self::SUCCESS;
    }
}
