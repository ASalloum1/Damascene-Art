<?php

namespace App\Services\reviews;

/**
 * The review emotion model used by the queue and the staff catalogue (ADRs 0033 and 0041).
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
