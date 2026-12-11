<?php

namespace App\Services\reviews;

/**
 * Production's analyser until a tuned model is wired (#235): it reports itself
 * unavailable, so every text review stays pending analysis and the screens say
 * the analysis is unavailable. It never makes up a result.
 */
class UnavailableReviewEmotionAnalyser implements ReviewEmotionAnalyser
{
    public function available(): bool
    {
        return false;
    }

    public function analyse(string $text): EmotionAnalysis
    {
        throw new ReviewAnalysisUnavailable('No review emotion model is wired yet.');
    }
}
