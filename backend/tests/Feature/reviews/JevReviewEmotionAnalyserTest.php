<?php

namespace Tests\Feature\reviews;

use App\Services\reviews\ReviewAnalysisUnavailable;
use App\Services\reviews\ReviewEmotionAnalyser;
use App\Services\reviews\UnavailableReviewEmotionAnalyser;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;
use UnexpectedValueException;

class JevReviewEmotionAnalyserTest extends TestCase
{
    private const ENDPOINT = 'https://api.typesafe.ai/v1/systemone';

    private const AT_THRESHOLD = [
        'joy' => 0.20, 'sadness' => 0.15, 'anger' => 0.75,
        'fear' => 0.50, 'disgust' => 0.15, 'surprise' => 0.75,
    ];

    private static function response(): array
    {
        return [
            'model' => 'jev-1.14.0',
            'answers' => array_map(fn ($value) => ['type' => 'noul', 'noul' => $value], self::AT_THRESHOLD),
        ];
    }

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
    }

    public function test_the_test_suite_never_inherits_a_paid_key(): void
    {
        Http::fake();
        $this->assertTrue(config('services.typesafe.api_key') === '');
        $this->assertFalse(app(ReviewEmotionAnalyser::class)->available());
        Http::assertNothingSent();
    }

    public function test_missing_blank_and_invalid_keys_leave_the_analyser_unavailable_without_a_probe(): void
    {
        Http::fake();
        foreach ([null, '', '  ', "bad\nkey", 'bad key', true] as $key) {
            config(['services.typesafe.api_key' => $key]);
            $analyser = app(ReviewEmotionAnalyser::class);
            $this->assertInstanceOf(UnavailableReviewEmotionAnalyser::class, $analyser);
            $this->assertFalse($analyser->available());
        }
        Http::assertNothingSent();
    }

    public function test_the_thresholds_and_questions_are_the_ones_the_frozen_test_scored(): void
    {
        $scored = json_decode(file_get_contents(base_path('../ai-services/review-emotion/results/jev-test.json')), true, flags: JSON_THROW_ON_ERROR);

        // The two tests below hold the analyser itself to AT_THRESHOLD, from both sides.
        $this->assertEquals($scored['thresholds'], self::AT_THRESHOLD);
        $this->assertSame('jev-1.14.0', $scored['model']);
        $this->assertSame($scored['questions_sha256'], hash_file('sha256', base_path('../ai-services/review-emotion/benchmark/questions.json')));
    }

    public function test_one_request_uses_the_python_preprocessing_frozen_questions_and_inclusive_thresholds(): void
    {
        config(['services.typesafe.api_key' => ' synthetic ']);
        Http::fake([self::ENDPOINT => Http::response(self::response())]);

        $result = app(ReviewEmotionAnalyser::class)->analyse(
            'أإآٱ مكتبة على جـمـيـل Great DAY | أحـلى قطعة ABC | سعـيـدة جدا SAD ParCel'
        );

        Http::assertSentCount(1);
        [$request] = Http::recorded()->sole();
        $this->assertSame('POST', $request->method());
        $this->assertTrue($request->hasHeader('Authorization', 'Bearer synthetic'));
        $this->assertTrue($request->isJson());
        $this->assertSame('jev-1.14.0', $request['model']);
        $this->assertSame(['review' => 'اااا مكتبه علي جميل great day | احلي قطعه abc | سعيده جدا sad parcel'], $request['state']);
        $sheet = json_decode(file_get_contents(base_path('../ai-services/review-emotion/benchmark/questions.json')), true, flags: JSON_THROW_ON_ERROR);
        $this->assertSame('v1', $sheet['version']);
        $this->assertSame(array_keys(self::AT_THRESHOLD), array_keys($request['questions']));
        foreach ($sheet['questions'] as $question) {
            $this->assertSame([
                'type' => 'noul',
                'instructions' => $question['instructions'],
                'criteria' => $question['criteria'],
            ], $request['questions'][$question['emotion']]);
        }
        $this->assertSame(self::AT_THRESHOLD, $result->emotions);
    }

    public static function invalidResponses(): iterable
    {
        $valid = self::response();
        foreach ([302, 400] as $status) {
            yield "HTTP {$status}" => [$valid, $status];
        }
        yield 'invalid JSON' => ['{'];
        yield 'wrong model' => [['model' => 'jev-1.13.0'] + $valid];
        yield 'nouls instead of answers' => [['model' => $valid['model'], 'nouls' => $valid['answers']]];
        yield 'missing answer' => [['answers' => array_slice($valid['answers'], 1)] + $valid];
        yield 'extra answer' => [['answers' => $valid['answers'] + ['other' => $valid['answers']['joy']]] + $valid];
        foreach ([
            'wrong type' => ['type' => 'boolean', 'noul' => 1],
            'missing value' => ['type' => 'noul'],
            'numeric string' => ['type' => 'noul', 'noul' => '0.5'],
            'boolean' => ['type' => 'noul', 'noul' => false],
            'negative' => ['type' => 'noul', 'noul' => -0.01],
            'above one' => ['type' => 'noul', 'noul' => 1.01],
        ] as $case => $answer) {
            $body = $valid;
            $body['answers']['surprise'] = $answer;
            yield $case => [$body];
        }
    }

    public function test_a_probability_just_below_its_threshold_is_not_active(): void
    {
        config(['services.typesafe.api_key' => 'synthetic']);
        $body = self::response();
        foreach (self::AT_THRESHOLD as $emotion => $threshold) {
            $body['answers'][$emotion]['noul'] = $threshold - 0.001;
        }
        Http::fake([self::ENDPOINT => Http::response($body)]);

        $this->assertSame([], app(ReviewEmotionAnalyser::class)->analyse('A review')->emotions);
    }

    public static function outages(): iterable
    {
        foreach ([401, 402, 403, 408, 429, 500, 503] as $status) {
            yield "HTTP {$status}" => [$status];
        }
        yield 'no connection' => [null];
    }

    #[DataProvider('outages')]
    public function test_an_answer_the_next_review_would_get_too_means_the_service_is_unavailable(?int $status): void
    {
        config(['services.typesafe.api_key' => 'synthetic']);
        Http::fake([self::ENDPOINT => $status === null ? Http::failedConnection() : Http::response('Private response', $status)]);

        $this->expectException(ReviewAnalysisUnavailable::class);
        try {
            app(ReviewEmotionAnalyser::class)->analyse('A review');
        } finally {
            Http::assertSentCount(1);
        }
    }

    #[DataProvider('invalidResponses')]
    public function test_a_bad_response_throws_without_a_second_request(array|string $body, int $status = 200): void
    {
        config(['services.typesafe.api_key' => 'synthetic']);
        Http::fake([self::ENDPOINT => Http::response($body, $status)]);

        $this->expectException(UnexpectedValueException::class);
        try {
            app(ReviewEmotionAnalyser::class)->analyse('A review');
        } finally {
            Http::assertSentCount(1);
        }
    }
}
