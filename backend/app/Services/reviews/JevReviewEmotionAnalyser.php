<?php

namespace App\Services\reviews;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use UnexpectedValueException;

final readonly class JevReviewEmotionAnalyser implements ReviewEmotionAnalyser
{
    private const MODEL_ID = 'jev';

    private const VERSION = '1.14.0';

    private const MODEL = self::MODEL_ID.'-'.self::VERSION;

    // Frozen dev thresholds for questions v1 (#121, Part B).
    private const THRESHOLDS = [
        'joy' => 0.20,
        'sadness' => 0.15,
        'anger' => 0.75,
        'fear' => 0.50,
        'disgust' => 0.15,
        'surprise' => 0.75,
    ];

    public function __construct(#[\SensitiveParameter] private string $key) {}

    public function available(): bool
    {
        return true;
    }

    public function analyse(string $text): EmotionAnalysis
    {
        $request = [
            'model' => self::MODEL,
            'state' => ['review' => $this->preprocess($text)],
            'questions' => $this->questions(),
        ];

        try {
            $response = Http::withToken($this->key)->timeout(10)->withoutRedirecting()
                ->post('https://api.typesafe.ai/v1/systemone', $request);
        } catch (ConnectionException) {
            throw new ReviewAnalysisUnavailable('Jev did not answer.');
        }

        // These answers concern the service or the key, so the next review would get the same one.
        if ($response->serverError() || in_array($response->status(), [401, 402, 403, 408, 429], true)) {
            throw new ReviewAnalysisUnavailable('Jev cannot answer now.');
        }
        if (! $response->successful()) {
            throw new UnexpectedValueException('Jev request failed.');
        }

        $body = $response->json();
        $answers = $body['answers'] ?? null;
        if (($body['model'] ?? null) !== self::MODEL || ! is_array($answers) || count($answers) !== count(self::THRESHOLDS)) {
            throw new UnexpectedValueException('Expected the pinned Jev model and six answers.');
        }

        $active = [];
        foreach (self::THRESHOLDS as $emotion => $threshold) {
            $answer = $answers[$emotion] ?? null;
            $value = $answer['noul'] ?? null;
            if (($answer['type'] ?? null) !== 'noul' || (! is_int($value) && ! is_float($value)) || $value < 0 || $value > 1) {
                throw new UnexpectedValueException('Invalid Jev probability.');
            }

            if ($value >= $threshold) {
                $active[$emotion] = (float) $value;
            }
        }

        return new EmotionAnalysis($active, self::MODEL_ID, self::VERSION);
    }

    private function preprocess(string $text): string
    {
        return mb_strtolower(strtr($text, [
            'أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ٱ' => 'ا',
            'ة' => 'ه', 'ى' => 'ي', 'ـ' => '',
        ]), 'UTF-8');
    }

    private function questions(): array
    {
        $path = base_path('../ai-services/review-emotion/benchmark/questions.json');
        $sheet = json_decode(file_get_contents($path), true, flags: JSON_THROW_ON_ERROR);
        $questions = [];
        foreach ($sheet['questions'] as $question) {
            $questions[$question['emotion']] = [
                'type' => 'noul',
                'instructions' => $question['instructions'],
                'criteria' => $question['criteria'],
            ];
        }

        return $questions;
    }
}
