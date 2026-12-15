<?php

namespace App\Services\reviews;

/**
 * Without a configured key, text reviews stay pending and stored results remain visible.
 */
class UnavailableReviewEmotionAnalyser implements ReviewEmotionAnalyser
{
    public function available(): bool
    {
        return false;
    }

    public function analyse(string $text): EmotionAnalysis
    {
        throw new ReviewAnalysisUnavailable('No review emotion model is configured.');
    }
}
