<?php

namespace Tests\Feature\visualSearch;

use App\Console\Commands\SyncProductImagesToVisualSearch;
use App\Models\ProductImage;
use App\Services\shared\ProductImageGalleryService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class ProductImageVisualSearchSyncCommandTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE_URL = 'http://visual-search.internal:18002';

    private const API_KEY = 'test-visual-search-key';

    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.visual_search.url' => self::SERVICE_URL,
            'services.visual_search.api_key' => self::API_KEY,
        ]);
        Http::preventStrayRequests();
    }

    public function test_successful_upsert_is_acknowledged_and_not_delivered_twice(): void
    {
        Storage::fake('public');
        $image = $this->createIndexedImage();
        $indexPayload = null;
        Http::fake(function ($request) use (&$indexPayload) {
            $indexPayload = ['url' => $request->url(), 'body' => $request->body(), 'key' => $request->header('X-API-Key')];

            return Http::response(['indexed' => true], 201);
        });

        $this->artisan('product-images:sync-visual-search')->assertExitCode(0);
        $this->assertDatabaseMissing('product_image_visual_search_outbox', ['product_image_id' => $image->id]);
        $this->assertIsArray($indexPayload);
        $this->assertSame([self::API_KEY], $indexPayload['key']);
        $this->assertStringEndsWith('/api/v1/index/add', $indexPayload['url']);
        $this->assertSame((string) $image->id, self::multipartValue($indexPayload['body'], 'item_id'));
        $this->assertSame('1', self::multipartValue($indexPayload['body'], 'revision'));
        $this->assertStringContainsString('filename="product-image-'.$image->id.'.png"', $indexPayload['body']);

        Http::fake(['*/api/v1/index/items' => Http::response(['items' => [$image->id]])]);
        $this->artisan('product-images:sync-visual-search')->assertExitCode(0);
        Http::assertNotSent(fn ($request): bool => $request->method() === 'POST');
    }

    public function test_failed_visual_search_keeps_the_outbox_record_for_retry(): void
    {
        Storage::fake('public');
        $image = $this->createIndexedImage();
        Http::fake(['*' => Http::response(['detail' => 'unavailable'], 503)]);

        $this->artisan('product-images:sync-visual-search')->assertExitCode(1);
        $this->assertDatabaseHas('product_image_visual_search_outbox', [
            'product_image_id' => $image->id,
            'revision' => 1,
            'action' => 'upsert',
        ]);
    }

    public function test_an_unreadable_local_image_stays_pending_without_blocking_later_images(): void
    {
        Storage::fake('public');
        $missing = $this->createIndexedImage();
        $missing->forceFill(['image_path' => 'ceramic-vase.jpg'])->save();
        Storage::disk('public')->put('product-images/not-an-image.png', 'plain text');
        $unsupported = $this->addIndexedImage($missing->product_id, 'product-images/not-an-image.png', 1);
        $readable = $this->addIndexedImage($missing->product_id, 'product-images/test.png', 2);
        Log::spy();
        $indexed = [];
        Http::fake(function ($request) use (&$indexed) {
            if ($request->method() === 'GET') {
                return Http::response(['items' => $indexed]);
            }
            $indexed[] = self::multipartValue($request->body(), 'item_id');

            return Http::response(['indexed' => true], 201);
        });

        $this->artisan('product-images:sync-visual-search')
            ->expectsOutputToContain('2 visual-search update(s) remain pending.')
            ->assertExitCode(1);

        $this->assertSame([(string) $readable->id], $indexed);
        $this->assertDatabaseMissing('product_image_visual_search_outbox', ['product_image_id' => $readable->id]);
        foreach ([$missing, $unsupported] as $image) {
            $this->assertDatabaseHas('product_image_visual_search_outbox', [
                'product_image_id' => $image->id,
                'revision' => 1,
                'action' => 'upsert',
            ]);
        }
        Log::shouldHaveReceived('warning')->with(
            'SyncProductImagesToVisualSearch skipped a gallery image it could not read.',
            \Mockery::on(fn (array $context): bool => $context['product_image_id'] === $missing->id
                && $context['reason'] === 'The gallery image file is missing from public storage.'),
        )->once();
        Log::shouldHaveReceived('warning')->with(
            'SyncProductImagesToVisualSearch skipped a gallery image it could not read.',
            \Mockery::on(fn (array $context): bool => $context['product_image_id'] === $unsupported->id
                && $context['reason'] === 'The gallery image is not a supported image.'),
        )->once();

        // The skipped images are retried on every run until their files are fixed.
        Storage::disk('public')->put('ceramic-vase.jpg', base64_decode(self::PNG_BASE64, true));
        $this->artisan('product-images:sync-visual-search')->assertExitCode(1);
        $this->assertSame([(string) $readable->id, (string) $missing->id], $indexed);
        $this->assertDatabaseMissing('product_image_visual_search_outbox', ['product_image_id' => $missing->id]);
        $this->assertDatabaseHas('product_image_visual_search_outbox', ['product_image_id' => $unsupported->id]);
    }

    public function test_revision_change_during_delivery_is_delivered_before_the_command_finishes(): void
    {
        Storage::fake('public');
        $image = $this->createIndexedImage();
        Http::fake(function ($request) use ($image) {
            static $changed = false;
            if (! $changed) {
                DB::table('product_image_visual_search_outbox')->where('product_image_id', $image->id)->update([
                    'revision' => 2,
                    'action' => 'delete',
                ]);
                $changed = true;
            }

            return Http::response(['indexed' => true], $request->method() === 'DELETE' ? 200 : 201);
        });

        $this->artisan('product-images:sync-visual-search')->assertExitCode(0);

        Http::assertSent(fn ($request) => str_contains($request->url(), '/api/v1/index/'.$image->id)
            && str_contains($request->url(), 'revision=2')
            && $request->header('X-API-Key') === [self::API_KEY]);
        $this->assertDatabaseMissing('product_image_visual_search_outbox', ['product_image_id' => $image->id]);
    }

    public function test_a_contended_lock_leaves_pending_work_for_the_next_run(): void
    {
        Storage::fake('public');
        $image = $this->createIndexedImage();
        $lock = Cache::lock(SyncProductImagesToVisualSearch::LOCK_NAME, SyncProductImagesToVisualSearch::LOCK_LEASE_SECONDS);
        $this->assertTrue($lock->get());
        Http::fake();

        try {
            $this->artisan('product-images:sync-visual-search')->assertExitCode(0);
            $this->artisan('product-images:sync-visual-search --require-complete')->assertExitCode(75);
        } finally {
            $lock->release();
        }

        Http::assertNothingSent();
        $this->assertDatabaseHas('product_image_visual_search_outbox', ['product_image_id' => $image->id]);
    }

    public function test_the_lock_is_released_after_a_failed_delivery(): void
    {
        Storage::fake('public');
        $image = $this->createIndexedImage();
        Http::fake(['*' => Http::response(['detail' => 'unavailable'], 503)]);

        $this->artisan('product-images:sync-visual-search')->assertExitCode(1);

        $lock = Cache::lock(SyncProductImagesToVisualSearch::LOCK_NAME, SyncProductImagesToVisualSearch::LOCK_LEASE_SECONDS);
        $this->assertTrue($lock->get());
        $lock->release();
        $this->assertDatabaseHas('product_image_visual_search_outbox', ['product_image_id' => $image->id]);
    }

    public function test_each_record_gets_a_fresh_lease_even_when_batch_time_exceeds_five_minutes(): void
    {
        Storage::fake('public');
        $first = $this->createIndexedImage();
        $images = [$first];
        foreach ([1, 2] as $index) {
            $image = ProductImage::query()->create([
                'product_id' => $first->product_id,
                'image_path' => 'product-images/test.png',
                'source' => 'uploaded',
                'is_primary' => false,
                'sort_order' => $index,
            ]);
            DB::table('product_image_visual_search_outbox')->insert([
                'product_image_id' => $image->id,
                'revision' => 1,
                'action' => 'upsert',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $images[] = $image;
        }
        $requests = 0;
        $competingLockResults = [];
        Http::fake(function ($request) use (&$requests, &$competingLockResults) {
            if ($request->method() === 'GET') {
                return Http::response(['items' => []]);
            }
            if ($requests > 0) {
                $competitor = Cache::lock(SyncProductImagesToVisualSearch::LOCK_NAME, SyncProductImagesToVisualSearch::LOCK_LEASE_SECONDS);
                $competingLockResults[] = $competitor->get();
                if (end($competingLockResults)) {
                    $competitor->release();
                }
            }
            if ($requests < 2) {
                $this->travel(151)->seconds();
            }
            $requests++;

            return Http::response(['indexed' => true], 201);
        });

        $this->artisan('product-images:sync-visual-search', ['--limit' => 3])->assertExitCode(0);

        $this->assertSame([false, false], $competingLockResults);
        $this->assertDatabaseCount('product_image_visual_search_outbox', 0);
    }

    public function test_delete_tombstone_is_sent_with_its_revision(): void
    {
        $image = $this->createIndexedImage();
        $image->delete();
        DB::table('product_image_visual_search_outbox')->where('product_image_id', $image->id)->update([
            'revision' => 2,
            'action' => 'delete',
        ]);
        Http::fake(['*' => Http::response(['removed' => true], 200)]);

        $this->artisan('product-images:sync-visual-search')->assertExitCode(0);
        Http::assertSent(fn ($request) => str_contains($request->url(), '/api/v1/index/'.$image->id)
            && str_contains($request->url(), 'revision=2'));
        $this->assertDatabaseMissing('product_image_visual_search_outbox', ['product_image_id' => $image->id]);
    }

    public function test_a_photo_that_the_index_already_has_can_be_deleted_and_the_photos_after_it_still_arrive(): void
    {
        Storage::fake('public');
        [$actor, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $product->forceFill(['image' => null])->save();
        $gallery = app(ProductImageGalleryService::class);
        $photo = fn (): UploadedFile => UploadedFile::fake()->createWithContent('photo.png', base64_decode(self::PNG_BASE64, true));
        $photos = fn () => ProductImage::query()->where('product_id', $product->id);
        // The rule of the index (`_version_decision` in visual_search_service.py): a number it has seen cannot name another change.
        $index = [];
        Http::fake(function ($request) use (&$index) {
            $deleted = $request->method() === 'DELETE';
            $id = (int) ($deleted ? basename(parse_url($request->url(), PHP_URL_PATH)) : self::multipartValue($request->body(), 'item_id'));
            $revision = (int) ($deleted ? Str::after($request->url(), 'revision=') : self::multipartValue($request->body(), 'revision'));
            if ($revision <= ($index[$id]['revision'] ?? 0)) {
                return Http::response(['detail' => 'An item revision cannot be reused for a different action.'], 500);
            }
            $index[$id] = ['revision' => $revision, 'deleted' => $deleted];

            return Http::response([], 200);
        });

        $gallery->upload($product, [$photo(), $photo()], $actor);
        [$first, $second] = $photos()->orderBy('id')->pluck('id')->all();
        $this->artisan('product-images:sync-visual-search')->assertExitCode(0);
        // The numbers are seconds.
        sleep(1);
        $gallery->delete($product, $first);
        $gallery->upload($product, [$photo()], $actor);
        $third = $photos()->max('id');
        $this->artisan('product-images:sync-visual-search')->assertExitCode(0);

        $this->assertSame([$first => true, $second => false, $third => false], array_map(fn (array $one): bool => $one['deleted'], $index));
        $this->assertDatabaseCount('product_image_visual_search_outbox', 0);
    }

    /** The index starts empty when the photos are prepared in another way, or when its files are gone. Laravel's outbox knows nothing of that. */
    public function test_photos_that_the_index_lacks_are_sent_again(): void
    {
        Storage::fake('public');
        $kept = $this->createIndexedImage();
        $lost = $this->addIndexedImage($kept->product_id, 'product-images/test.png', 1);
        DB::table('product_image_visual_search_outbox')->delete();
        $new = $this->addIndexedImage($kept->product_id, 'product-images/test.png', 2);
        $sent = $this->fakeIndexThatHas([$kept->id, 999]);

        $this->artisan('product-images:sync-visual-search')->assertExitCode(0);

        // The photo that waited goes first. The lost one takes a number that is later than any it had.
        $this->assertSame([$new->id, $lost->id], array_keys($sent->getArrayCopy()));
        $this->assertSame(1, $sent[$new->id]);
        $this->assertGreaterThan(time() - 60, $sent[$lost->id]);
        $this->assertDatabaseCount('product_image_visual_search_outbox', 0);
    }

    public function test_a_complete_sync_needs_an_inventory_even_when_nothing_waits(): void
    {
        Http::fake(['*/api/v1/index/items' => Http::response([], 503)]);
        $this->artisan('product-images:sync-visual-search --require-complete')->assertFailed();
    }

    public function test_a_complete_sync_reports_a_partial_batch_for_retry(): void
    {
        Storage::fake('public');
        $image = $this->createIndexedImage();
        $this->addIndexedImage($image->product_id, 'product-images/test.png', 1);
        $this->fakeIndexThatHas([]);

        $this->artisan('product-images:sync-visual-search --require-complete --limit=1')->assertExitCode(75);
        $this->assertDatabaseCount('product_image_visual_search_outbox', 1);
    }

    public function test_a_service_that_does_not_say_what_it_has_still_gets_the_waiting_photos(): void
    {
        Storage::fake('public');
        $image = $this->createIndexedImage();
        Log::spy();
        Http::fake(['*/api/v1/index/items' => Http::response(['detail' => 'Not Found'], 404), '*' => Http::response(['indexed' => true], 201)]);

        $this->artisan('product-images:sync-visual-search')->assertExitCode(0);

        $this->assertDatabaseMissing('product_image_visual_search_outbox', ['product_image_id' => $image->id]);
        Log::shouldHaveReceived('warning')->with('SyncProductImagesToVisualSearch could not learn which photos the index has.', ['status' => 404])->once();
    }

    /** @param list<int> $has @return \ArrayObject<int, int> the revision of each photo that arrives */
    private function fakeIndexThatHas(array $has): \ArrayObject
    {
        $sent = new \ArrayObject;
        Http::fake(function ($request) use ($has, $sent) {
            if ($request->method() === 'GET') {
                return Http::response(['items' => $has, 'preparation' => 'test']);
            }
            $sent[(int) self::multipartValue($request->body(), 'item_id')] = (int) self::multipartValue($request->body(), 'revision');

            return Http::response(['indexed' => true], 201);
        });

        return $sent;
    }

    public function test_external_image_is_downloaded_safely_and_indexed_as_bytes(): void
    {
        $image = $this->createIndexedImage();
        $externalUrl = 'https://1.1.1.1/product.png?signature=keep';
        $image->forceFill(['image_path' => $externalUrl])->save();
        $png = base64_decode(self::PNG_BASE64, true);
        $indexPayload = null;

        Http::fake(function ($request) use ($externalUrl, $png, &$indexPayload) {
            if ($request->url() === $externalUrl) {
                return Http::response($png, 200, ['Content-Type' => 'image/png']);
            }

            $indexPayload = ['url' => $request->url(), 'body' => $request->body()];

            return Http::response(['indexed' => true], 201);
        });

        $this->artisan('product-images:sync-visual-search')->assertExitCode(0);

        // The internal key goes to the visual-search service only.
        Http::assertSent(fn ($request) => $request->url() === $externalUrl && ! $request->hasHeader('X-API-Key'));
        $this->assertIsArray($indexPayload);
        $this->assertStringEndsWith('/api/v1/index/add', $indexPayload['url']);
        $this->assertSame((string) $image->id, self::multipartValue($indexPayload['body'], 'item_id'));
        $this->assertSame('1', self::multipartValue($indexPayload['body'], 'revision'));
        $this->assertStringNotContainsString('name="product_id"', $indexPayload['body']);
        $this->assertStringNotContainsString('name="product_name"', $indexPayload['body']);
        $this->assertStringNotContainsString('name="image_url"', $indexPayload['body']);
        $this->assertStringContainsString('filename="product-image-'.$image->id.'.png"', $indexPayload['body']);
        $this->assertDatabaseMissing('product_image_visual_search_outbox', ['product_image_id' => $image->id]);
    }

    public function test_private_external_destinations_remain_pending_without_a_request(): void
    {
        $image = $this->createIndexedImage();
        $image->forceFill(['image_path' => 'http://127.0.0.1/latest.png'])->save();
        Http::fake();

        $this->artisan('product-images:sync-visual-search')->assertExitCode(1);

        Http::assertNotSent(fn ($request): bool => ! str_ends_with($request->url(), '/api/v1/index/items'));
        $this->assertDatabaseHas('product_image_visual_search_outbox', [
            'product_image_id' => $image->id,
            'revision' => 1,
            'action' => 'upsert',
        ]);
    }

    public function test_external_redirects_are_not_followed_and_remain_pending(): void
    {
        $image = $this->createIndexedImage();
        $externalUrl = 'https://1.1.1.1/product.png';
        $image->forceFill(['image_path' => $externalUrl])->save();
        Http::fake([$externalUrl => Http::response('', 302, ['Location' => 'http://127.0.0.1/latest.png'])]);

        $this->artisan('product-images:sync-visual-search')->assertExitCode(1);

        Http::assertSentCount(1);
        $this->assertDatabaseHas('product_image_visual_search_outbox', ['product_image_id' => $image->id]);
    }

    public function test_external_non_image_content_is_not_acknowledged(): void
    {
        $image = $this->createIndexedImage();
        $externalUrl = 'https://1.1.1.1/product.png';
        $image->forceFill(['image_path' => $externalUrl])->save();
        Http::fake([$externalUrl => Http::response('<html>not an image</html>', 200, ['Content-Type' => 'text/html'])]);

        $this->artisan('product-images:sync-visual-search')->assertExitCode(1);

        Http::assertSentCount(1);
        $this->assertDatabaseHas('product_image_visual_search_outbox', [
            'product_image_id' => $image->id,
            'action' => 'upsert',
        ]);
    }

    public function test_external_response_size_is_bounded_before_indexing(): void
    {
        $image = $this->createIndexedImage();
        $externalUrl = 'https://1.1.1.1/product.png';
        $image->forceFill(['image_path' => $externalUrl])->save();
        Http::fake([$externalUrl => Http::response('too large', 200, [
            'Content-Type' => 'image/png',
            'Content-Length' => (string) (10 * 1024 * 1024 + 1),
        ])]);

        $this->artisan('product-images:sync-visual-search')->assertExitCode(1);

        Http::assertSentCount(1);
        $this->assertDatabaseHas('product_image_visual_search_outbox', [
            'product_image_id' => $image->id,
            'action' => 'upsert',
        ]);
    }

    private function createIndexedImage(): ProductImage
    {
        [, , $store] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($store);
        $product->forceFill(['image' => null])->save();
        Storage::disk('public')->put('product-images/test.png', base64_decode(self::PNG_BASE64, true));
        $image = ProductImage::query()->create([
            'product_id' => $product->id,
            'image_path' => 'product-images/test.png',
            'source' => 'uploaded',
            'is_primary' => true,
            'sort_order' => 0,
        ]);
        DB::table('product_image_visual_search_outbox')->insert([
            'product_image_id' => $image->id,
            'revision' => 1,
            'action' => 'upsert',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $image;
    }

    private function addIndexedImage(int $productId, string $path, int $sortOrder): ProductImage
    {
        $image = ProductImage::query()->create([
            'product_id' => $productId,
            'image_path' => $path,
            'source' => 'uploaded',
            'is_primary' => false,
            'sort_order' => $sortOrder,
        ]);
        DB::table('product_image_visual_search_outbox')->insert([
            'product_image_id' => $image->id,
            'revision' => 1,
            'action' => 'upsert',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $image;
    }

    private static function multipartValue(string $body, string $name): ?string
    {
        foreach (preg_split('/--[^\\r\\n]+\\r\\n/', $body) ?: [] as $part) {
            if (! str_contains($part, 'name="'.$name.'"')) {
                continue;
            }

            $separator = strpos($part, "\r\n\r\n");
            if ($separator === false) {
                return null;
            }

            $value = substr($part, $separator + 4);
            $value = strstr($value, "\r\n--", true) ?: $value;

            return rtrim($value, "\r\n");
        }

        return null;
    }
}
