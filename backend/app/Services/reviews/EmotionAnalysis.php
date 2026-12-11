<?php

namespace App\Services\reviews;

/**
 * One analysed text: its active emotions with their probabilities, and the model that found them.
 */
final readonly class EmotionAnalysis
{
    /**
     * @param  array<string, float>  $emotions  emotion key => probability, active emotions only
     */
    public function __construct(
        public array $emotions,
        public string $modelId,
        public string $modelVersion,
    ) {}
}
