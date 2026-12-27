<?php

namespace Tests\Feature\System;

use App\Jobs\AnalyseReviewEmotions;
use App\Jobs\RankSimilarProductsByShape;
use App\Jobs\TranslateBranchText;
use App\Jobs\TranslateProductName;
use App\Models\ProductImage;
use App\Models\RateFeedback;
use App\Services\customers\ProductShapeRanking;
use App\Services\reviews\ReviewAnalysisUnavailable;
use App\Services\reviews\ReviewEmotionAnalyser;
use App\Support\ReviewAnalysis;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\FindsWritesOutsideTransactions;
use Tests\Fakes\FakeReviewEmotionAnalyser;
use Tests\TestCase;

/**
 * What a queued job keeps after a service answered is one short transaction, and nothing in it waits for the
 * network (ADR 0060). RestorationLineTest does the same for the restorations.
 */
class QueuedJobWritesTest extends TestCase
{
    use CreatesPortalFixtures;
    use FindsWritesOutsideTransactions;
    use RefreshDatabase;

    /** How deep in transactions the job was while it waited for its service. */
    private ?int $askedAt = null;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            // As in .env.example: a kept value is a write too.
            'cache.default' => 'database',
            'services.chatbot.url' => 'http://chatbot.internal',
            'services.chatbot.api_key' => 'test-shared-secret',
            'services.visual_search.url' => 'http://visual-search.internal',
            'services.visual_search.api_key' => 'test-visual-search-key',
        ]);
        Storage::fake('public');
        Http::preventStrayRequests();
        Queue::fake();
    }

    /** @param callable(self): array{object, callable(): bool} $prepare the job, and whether it kept its result */
    #[DataProvider('jobs')]
    public function test_a_job_asks_its_service_first_and_then_writes_in_a_transaction(callable $prepare): void
    {
        [$job, $kept] = $prepare($this);
        $outside = DB::transactionLevel();

        $alone = $this->writesOutsideTransactions(fn () => $this->app->call([$job, 'handle']));

        $this->assertSame($outside, $this->askedAt);
        $this->assertTrue($kept());
        $this->assertSame([], $alone);
    }

    /** @return array<string, array{callable(self): array{object, callable(): bool}}> */
    public static function jobs(): array
    {
        return [
            'a product name' => [fn (self $test): array => $test->productName()],
            'a branch text' => [fn (self $test): array => $test->branchText()],
            'similar products' => [fn (self $test): array => $test->similarProducts()],
            'a pause of the review analysis' => [fn (self $test): array => $test->pausedAnalysis()],
        ];
    }

    private function productName(): array
    {
        $product = $this->createLegacyProduct($this->createStoreManagerWithStore()[2], 'صندوق خشبي', 10, 10, 1, 'Boxes');
        $this->answer(['name' => 'Wooden Box']);

        return [new TranslateProductName($product->id), fn (): bool => $product->fresh()->getAttribute('name_en_auto') === 'Wooden Box'];
    }

    private function branchText(): array
    {
        $branch = $this->createStoreManagerWithStore()[2];
        $branch->update(['address' => 'دمشق القديمة']);
        $this->answer(['text' => 'Old Damascus']);

        return [new TranslateBranchText($branch->id, 'address'), fn (): bool => $branch->fresh()->getAttribute('address_en_auto') === 'Old Damascus'];
    }

    private function similarProducts(): array
    {
        $product = $this->createLegacyProduct($this->createStoreManagerWithStore()[2], 'Round Box', 10, 10, 1, 'Boxes');
        Storage::disk('public')->put('box.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=', true));
        ProductImage::query()->create(['product_id' => $product->id, 'image_path' => 'box.png', 'source' => 'uploaded', 'is_primary' => true, 'sort_order' => 0]);
        $this->answer(['query_processed' => true, 'results_count' => 0, 'results' => [], 'response_time_ms' => 1.0]);

        return [new RankSimilarProductsByShape($product->id, 'any'), fn (): bool => app(ProductShapeRanking::class)->rankedIds($product->fresh()) === []];
    }

    private function pausedAnalysis(): array
    {
        [, $customer] = $this->createCustomer();
        $review = RateFeedback::query()->forceCreate(['customer_id' => $customer->id, 'rate' => 3, 'feedback' => 'Good.', 'status' => 'pending'])->fresh();
        $this->app->instance(ReviewEmotionAnalyser::class, new FakeReviewEmotionAnalyser(function (): array {
            $this->askedAt = DB::transactionLevel();
            throw new ReviewAnalysisUnavailable('down');
        }));

        return [new AnalyseReviewEmotions($review), fn (): bool => ! ReviewAnalysis::serviceAvailable()];
    }

    /** @param array<string, mixed> $answer */
    private function answer(array $answer): void
    {
        Http::fake(function () use ($answer) {
            $this->askedAt = DB::transactionLevel();

            return Http::response($answer);
        });
    }
}
