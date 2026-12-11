<?php

namespace App\Console\Commands;

use App\Models\RateFeedback;
use App\Models\RateFeedbackProduct;
use App\Services\reviews\ReviewEmotionAnalyser;
use App\Support\ReviewAnalysis;
use Illuminate\Console\Command;

/**
 * Queues every text review still pending analysis (ADR 0033). Run it once a model
 * is wired (#235), or after the analyser was down, to analyse what waited meanwhile.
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

        $queued = 0;
        foreach ([RateFeedbackProduct::class, RateFeedback::class] as $model) {
            $model::query()
                ->where('analysis_status', ReviewAnalysis::PENDING)
                ->whereNotNull('feedback')
                ->whereRaw("TRIM(feedback) != ''")
                ->orderBy('id')
                ->each(function (RateFeedback|RateFeedbackProduct $review) use (&$queued): void {
                    ReviewAnalysis::queue($review);
                    $queued++;
                });
        }

        $this->info("Queued {$queued} reviews for emotion analysis.");

        return self::SUCCESS;
    }
}
