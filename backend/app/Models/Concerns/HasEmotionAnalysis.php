<?php

namespace App\Models\Concerns;

use App\Support\ReviewAnalysis;

/**
 * A review's emotion analysis follows its text (ADR 0033): a new or changed text
 * waits for the analyser with any earlier result cleared, and a review without
 * text has nothing to analyse. Stars never count.
 */
trait HasEmotionAnalysis
{
    protected static function bootHasEmotionAnalysis(): void
    {
        static::saving(function (self $review): void {
            if ($review->exists && ! $review->isDirty('feedback')) {
                return;
            }

            $review->forceFill([
                'analysis_status' => ReviewAnalysis::hasText($review) ? ReviewAnalysis::PENDING : ReviewAnalysis::NO_TEXT,
                'analysis_emotions' => null,
                'analysis_model_id' => null,
                'analysis_model_version' => null,
                'analysed_at' => null,
            ]);
        });
    }

    public function initializeHasEmotionAnalysis(): void
    {
        $this->mergeCasts([
            'analysis_emotions' => 'array',
            'analysed_at' => 'datetime',
        ]);
    }
}
