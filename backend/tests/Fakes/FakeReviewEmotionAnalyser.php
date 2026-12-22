<?php

namespace Tests\Fakes;

use App\Services\reviews\EmotionAnalysis;
use App\Services\reviews\ReviewEmotionAnalyser;
use Closure;

/**
 * Stands in for the review emotion model in tests (ADR 0033). `$result` is the
 * active emotions it answers with, or a closure that receives the text and
 * returns them or throws.
 */
class FakeReviewEmotionAnalyser implements ReviewEmotionAnalyser
{
    /** @var list<string> Every text it was asked to analyse. */
    public array $texts = [];

    /**
     * @param  array<string, float>|Closure(string): array<string, float>  $result
     */
    public function __construct(
        private readonly array|Closure $result = [],
        private readonly bool $available = true,
    ) {}

    public function available(): bool
    {
        return $this->available;
    }

    public function analyse(string $text): EmotionAnalysis
    {
        $this->texts[] = $text;
        $emotions = $this->result instanceof Closure ? ($this->result)($text) : $this->result;

        return new EmotionAnalysis($emotions, 'fake-emotion-model', '2026.12-test');
    }
}
