<?php

namespace App\Services\reviews;

/**
 * The one door to the review emotion model (ADR 0033). Production binds
 * UnavailableReviewEmotionAnalyser until a tuned model is wired (#235); tests
 * bind a fake here.
 */
interface ReviewEmotionAnalyser
{
    /** Whether a model is wired and expected to answer; the review screens say so when it is not. */
    public function available(): bool;

    /**
     * The emotions active in one review text, after the model's own thresholds.
     * None active means the text is neutral.
     *
     * @throws ReviewAnalysisUnavailable when no model can answer now
     */
    public function analyse(string $text): EmotionAnalysis;
}
