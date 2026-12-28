<?php

namespace Tests\Feature\visualSearch;

use App\Models\ProductImage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class VisualSearchLiveRoundCommandTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const APP_URL = 'http://laravel.local:8000';

    private const SERVICE_URL = 'http://visual-search.internal:18002';

    private string $workDir;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.visual_search.url' => self::SERVICE_URL,
            'services.visual_search.api_key' => 'live-key',
        ]);
        Http::preventStrayRequests();
        $this->workDir = sys_get_temp_dir().'/live-round-'.bin2hex(random_bytes(6));
        File::ensureDirectoryExists($this->workDir.'/queries');
        foreach (['box-holdout.png', 'tissue.png', 'car.png'] as $name) {
            file_put_contents($this->workDir.'/queries/'.$name, 'image-bytes-'.$name);
        }
        file_put_contents($this->workDir.'/manifest.json', json_encode(['queries' => [
            ['query' => 'queries/box-holdout.png', 'expected' => 'صندوق 1', 'case' => 'other_photo'],
            ['query' => 'queries/tissue.png', 'expected' => 'علبة محارم 2', 'case' => 'exact'],
            ['query' => 'queries/car.png', 'expected' => 'none'],
        ]], JSON_UNESCAPED_UNICODE));
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->workDir);
        parent::tearDown();
    }

    public function test_each_query_goes_through_the_laravel_endpoint_and_the_report_records_rank_scores_and_status(): void
    {
        Http::fake(function (Request $request) {
            $this->assertSame(self::APP_URL.'/api/visual-search', $request->url());
            $body = $request->body();
            if (str_contains($body, 'image-bytes-box-holdout.png')) {
                return Http::response(['results' => [
                    $this->card(1, 'صندوق 2', 0.71),
                    $this->card(2, 'صندوق 1', 0.66),
                ]]);
            }
            if (str_contains($body, 'image-bytes-tissue.png')) {
                return Http::response(['results' => [$this->card(1, 'علبة محارم 2', 0.99)]]);
            }

            return Http::response(['service_available' => false, 'results' => []], 503);
        });

        $this->artisan('visual-search:live-round', [
            'manifest' => $this->workDir.'/manifest.json',
            'output' => $this->workDir.'/report',
            '--base-url' => self::APP_URL,
            '--pause' => 0,
        ])->assertExitCode(0);

        $report = json_decode((string) file_get_contents($this->workDir.'/report/live-round.json'), true);
        [$holdout, $exact, $none] = $report['queries'];

        $this->assertSame(200, $holdout['status']);
        $this->assertSame(2, $holdout['expected_rank']);
        $this->assertTrue($holdout['passed']);
        $this->assertSame([['rank' => 1, 'name' => 'صندوق 2', 'score' => 0.71], ['rank' => 2, 'name' => 'صندوق 1', 'score' => 0.66]], $holdout['top5']);
        $this->assertIsFloat($holdout['latency_ms']);

        $this->assertSame(1, $exact['expected_rank']);
        $this->assertTrue($exact['passed']);

        $this->assertSame(503, $none['status']);
        $this->assertFalse($none['passed'], 'An unavailable service is not a successful no-match.');

        $this->assertSame(['exact' => '1/1', 'other_photo' => '1/1', 'no_match' => '0/1'], $report['summary']['passed']);

        $markdown = (string) file_get_contents($this->workDir.'/report/live-round.md');
        $this->assertStringContainsString('| queries/box-holdout.png | other_photo | صندوق 1 | 200 | 2 |', $markdown);
        $this->assertStringContainsString('صندوق 2 (0.710)', $markdown);
        Http::assertSentCount(3);
    }

    public function test_raw_mode_reads_unfiltered_scores_from_the_service_with_the_internal_key(): void
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $box = $this->createProduct($store, 'صندوق 1');
        $other = $this->createProduct($store, 'صندوق 2');
        $boxImage = ProductImage::query()->create(['product_id' => $box->id, 'image_path' => 'product-images/a.jpg', 'source' => 'uploaded', 'is_primary' => true, 'sort_order' => 0]);
        $otherImage = ProductImage::query()->create(['product_id' => $other->id, 'image_path' => 'product-images/b.jpg', 'source' => 'uploaded', 'is_primary' => true, 'sort_order' => 0]);

        Http::fake(function (Request $request) use ($boxImage, $otherImage) {
            if ($request->url() === self::SERVICE_URL.'/api/v1/search') {
                $this->assertSame(['live-key'], $request->header('X-API-Key'));
                $this->assertStringContainsString('name="min_score"', $request->body());
                // The limits are read from what customers' photos get.
                $this->assertStringContainsString('name="views"', $request->body());

                return Http::response(['min_score' => -1, 'results' => [
                    ['item_id' => $otherImage->id, 'score' => 0.41, 'rank' => 1],
                    ['item_id' => $boxImage->id, 'score' => 0.38, 'rank' => 2],
                ]]);
            }

            return Http::response(['results' => []]);
        });

        $this->artisan('visual-search:live-round', [
            'manifest' => $this->workDir.'/manifest.json',
            'output' => $this->workDir.'/report',
            '--base-url' => self::APP_URL,
            '--pause' => 0,
            '--raw' => true,
        ])->assertExitCode(0);

        $report = json_decode((string) file_get_contents($this->workDir.'/report/live-round.json'), true);
        $holdout = $report['queries'][0];
        $this->assertSame(0.38, $holdout['raw']['expected_best_score']);
        $this->assertSame(0.41, $holdout['raw']['top_score']);
        $this->assertSame(['item_id' => $otherImage->id, 'product' => 'صندوق 2', 'score' => 0.41], $holdout['raw']['hits'][0]);
        $this->assertSame(0.41, $report['queries'][2]['raw']['top_score']);
        $this->assertSame(0.41, $report['summary']['calibration']['no_match_max_score']);
        $this->assertSame(0.38, $report['summary']['calibration']['other_photo_min_expected_score']);
    }

    public function test_a_missing_query_file_or_an_output_folder_inside_the_repository_aborts(): void
    {
        Http::fake();
        unlink($this->workDir.'/queries/car.png');

        $this->artisan('visual-search:live-round', [
            'manifest' => $this->workDir.'/manifest.json',
            'output' => $this->workDir.'/report',
        ])->expectsOutputToContain('queries/car.png')->assertExitCode(1);

        file_put_contents($this->workDir.'/queries/car.png', 'image-bytes-car.png');
        $this->artisan('visual-search:live-round', [
            'manifest' => $this->workDir.'/manifest.json',
            'output' => base_path('storage/live-round'),
        ])->expectsOutputToContain('outside the repository')->assertExitCode(1);

        Http::assertNothingSent();
    }

    /** @return array<string, mixed> */
    private function card(int $rank, string $name, float $score): array
    {
        return ['rank' => $rank, 'similarity_score' => $score, 'product' => ['id' => $rank, 'name' => $name]];
    }
}
