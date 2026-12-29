<?php

namespace Tests\Feature\Scene;

use App\Http\Controllers\SceneController;
use App\Models\Customer;
use App\Models\CustomerSceneEdit;
use App\Models\Product;
use App\Models\ProductImage;
use App\Services\shared\SceneGenerationService;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\UploadedFile;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** «المنتج في غرفتك» (#402): a product of the shop and a photo of the customer's place, with or without a text. */
class ProductInPlaceTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE = 'http://scene.internal/customer-edit';

    /** An 8x8 PNG; the test environment has no GD, so UploadedFile::fake()->image() is unavailable. */
    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    /** After the picture's own end: it names the photo of the place wherever its bytes turn up. */
    private const PLACE_MARK = 'the-living-room-of-this-customer';

    private Customer $customer;

    private Product $product;

    /** @var list<string> the photos this test made */
    private array $files = [];

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.scene.url' => 'http://scene.internal', 'services.scene.api_key' => 'test-scene-secret',
            'services.scene.customer_edit_per_minute' => 50, 'services.scene.customer_edit_per_day' => 100,
        ]);
        Http::preventStrayRequests();
        Storage::fake('public');
        Storage::fake('local');

        [, , $store] = $this->createStoreManagerWithStore();
        $this->product = $this->createProduct($store, 'صندوق مربّع بزهور الصدف الأبيض');
        $this->picture('product-images/flower-side.png', 'side', sort: 0);
        $this->picture('product-images/flower-main.png', 'main', sort: 1, primary: true);
        [$user, $this->customer] = $this->createCustomer();
        $this->signInPortal($user);
    }

    protected function tearDown(): void
    {
        array_map(unlink(...), $this->files);
        parent::tearDown();
    }

    public function test_the_service_knows_when_laravel_stops_waiting(): void
    {
        $this->freezeSecond();
        $this->serviceDraws();
        $this->ask()->assertOk();
        Http::assertSent(fn (Request $request): bool => $request->hasHeader('X-Scene-Deadline', (string) (now()->timestamp + config('services.scene.timeout'))));
    }

    public function test_the_service_gets_the_products_own_photo_and_the_place(): void
    {
        $this->serviceDraws();

        $answer = $this->ask(['prompt' => 'على الطاولة قرب النافذة'])->assertOk();

        $this->assertSame(['id', 'image_url'], array_keys($answer->json()));
        Http::assertSentCount(1);
        Http::assertSent(function (Request $request): bool {
            $parts = collect($request->data())->keyBy('name');
            $this->assertEqualsCanonicalizing(['image', 'place', 'prompt', 'product_name'], $parts->keys()->all());
            // The gallery's main photo as it was uploaded, not one of its small copies.
            $this->assertSame(self::png('main'), $parts['image']['contents']);
            $this->assertSame('image/png', $parts['image']['headers']['Content-Type']);
            $this->assertSame(self::png(self::PLACE_MARK), $parts['place']['contents']);
            $this->assertSame('image/png', $parts['place']['headers']['Content-Type']);
            $this->assertSame('place.png', $parts['place']['filename']);
            $this->assertSame('على الطاولة قرب النافذة', $parts['prompt']['contents']);
            $this->assertSame('صندوق مربّع بزهور الصدف الأبيض', $parts['product_name']['contents']);

            return $request->url() === self::SERVICE && $request->hasHeader('X-API-Key', 'test-scene-secret');
        });
        $edit = CustomerSceneEdit::query()->sole();
        $this->assertSame([$this->customer->id, 'على الطاولة قرب النافذة', 'catalog', $this->product->id], [$edit->customer_id, $edit->prompt, $edit->source_type, $edit->source_product_id]);
    }

    public function test_the_last_pictures_name_the_product_they_show(): void
    {
        $this->serviceDraws();
        $this->ask()->assertOk();
        $edits = fn (): array => array_column($this->getJson('/api/customers/scene/customer-edits')->assertOk()->json('edits'), 'product_id');

        // Beside a picture its own product can be bought, whatever the page has chosen since.
        $this->assertSame([$this->product->id], $edits());
        // The number stays when the shop hides the product: what is on sale is the shop's own answer.
        $this->product->update(['online_hidden' => true]);
        $this->assertSame([$this->product->id], $edits());
        // A product that is deleted leaves its pictures without a number.
        $this->product->delete();
        $this->assertModelMissing($this->product);
        $this->assertSame([null], $edits());
    }

    /** @param array<string, string> $fields */
    #[DataProvider('noText')]
    public function test_the_text_may_be_left_out(array $fields): void
    {
        $this->serviceDraws();

        $this->ask($fields)->assertOk();

        Http::assertSent(fn (Request $request): bool => collect($request->data())->keyBy('name')['prompt']['contents'] === '');
        $this->assertSame('', CustomerSceneEdit::query()->sole()->prompt);
        $this->getJson('/api/customers/scene/customer-edits')->assertOk()->assertJsonPath('edits.0.prompt', '');
    }

    /** @return array<string, array{array<string, string>}> */
    public static function noText(): array
    {
        return ['left out' => [[]], 'empty' => [['prompt' => '']], 'only spaces' => [['prompt' => "  \n "]]];
    }

    public function test_a_photo_that_the_browser_sends_never_stands_for_the_product(): void
    {
        $this->serviceDraws();

        $this->ask(['image' => $this->file('mine.png', self::png('somebody else'))])->assertOk();

        Http::assertSent(fn (Request $request): bool => collect($request->data())->keyBy('name')['image']['contents'] === self::png('main'));
    }

    /** The page offers them too: the shop makes one like it on request. */
    public function test_a_sold_out_product_can_be_seen_in_a_room(): void
    {
        $this->serviceDraws();
        $this->product->forceFill(['amount' => 0])->save();
        $this->product->stockBalances()->update(['quantity' => 0]);
        $this->postJson('/api/customers/products/details', ['product_id' => $this->product->id])->assertOk()->assertJsonPath('data.product.in_stock', false);

        $this->ask([])->assertOk();
    }

    /** @param Closure(self): array<string, mixed> $fields */
    #[DataProvider('refusals')]
    public function test_what_is_wrong_is_said_at_its_own_field(Closure $fields, string $field, string $message): void
    {
        Http::fake();

        $this->ask($fields($this))
            ->assertUnprocessable()
            ->assertJsonPath('error_code', 'validation')
            ->assertJsonPath('message', $message)
            ->assertJsonPath("errors.{$field}.0", $message)
            ->assertJsonCount(1, 'errors');

        Http::assertNothingSent();
        $this->assertDatabaseCount('customer_scene_edits', 0);
    }

    /** @return array<string, array{Closure(self): array<string, mixed>, string, string}> */
    public static function refusals(): array
    {
        $gone = 'المنتج المختار غير موجود.';
        $type = 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP.';
        $file = fn (string $name, string $content): Closure => fn (self $test): array => ['place' => $test->file($name, $content)];
        $hide = fn (array $change): Closure => function (self $test) use ($change): array {
            $test->product->update($change);

            return [];
        };

        return [
            'no product' => [fn (): array => ['source_product_id' => null], 'source_product_id', 'يرجى اختيار منتج من المتجر.'],
            'an unknown product' => [fn (): array => ['source_product_id' => '99999'], 'source_product_id', $gone],
            'a product hidden from the site' => [$hide(['online_hidden' => true]), 'source_product_id', $gone],
            'a product with a hidden status' => [$hide(['status' => 'hidden']), 'source_product_id', $gone],
            'a product of a closed category' => [function (self $test): array {
                $test->product->category->update(['is_active' => false]);

                return [];
            }, 'source_product_id', $gone],
            'a product that has no photo' => [function (self $test): array {
                ProductImage::query()->delete();

                return [];
            }, 'source_product_id', 'لا تتوفر صورة لهذا المنتج الآن. اختر منتجاً آخر.'],
            'a product whose photo file is gone' => [function (self $test): array {
                Storage::disk('public')->delete('product-images/flower-main.png');

                return [];
            }, 'source_product_id', 'لا تتوفر صورة لهذا المنتج الآن. اختر منتجاً آخر.'],
            'the customer\'s own product' => [fn (self $test): array => ['source_type' => 'upload', 'image' => $test->file('mine.png', self::png('mine'))], 'source_type', 'مع صورة المكان يكون المنتج من المتجر.'],
            'a text file for the place' => [$file('room.txt', 'hello'), 'place', $type],
            'a text file that is called a photo' => [$file('room.jpg', 'hello'), 'place', $type],
            'a GIF for the place' => [$file('room.gif', "GIF89a\x01\x00\x01\x00\x00\x00\x00;"), 'place', $type],
            'a place over 10 MB' => [fn (self $test): array => ['place' => $test->place(10240 * 1024 + 1)], 'place', 'حجم الصورة يتجاوز 10 ميغابايت.'],
            'a place that is no file' => [fn (): array => ['place' => 'room.jpg'], 'place', 'تعذّر رفع صورة المكان. تأكد أن حجمها لا يتجاوز 10 ميغابايت.'],
            'a text over 1000 letters' => [fn (): array => ['prompt' => str_repeat('م', 1001)], 'prompt', 'الوصف أطول من 1000 حرف.'],
        ];
    }

    public function test_a_place_of_exactly_ten_megabytes_is_taken_whole(): void
    {
        $this->serviceDraws();
        $place = $this->place(10240 * 1024);

        $this->ask(['place' => $place])->assertOk();

        Http::assertSent(fn (Request $request): bool => strlen(collect($request->data())->keyBy('name')['place']['contents']) === 10240 * 1024);
    }

    public function test_a_place_that_the_service_cannot_open_is_refused_at_its_field(): void
    {
        Http::fake([self::SERVICE => Http::response(['detail' => 'unreadable place photo'], 422)]);

        $this->ask()->assertUnprocessable()
            ->assertExactJson(['error_code' => 'validation', 'message' => 'تعذّرت قراءة صورة المكان. اختر صورة أخرى.', 'errors' => ['place' => ['تعذّرت قراءة صورة المكان. اختر صورة أخرى.']]]);

        $this->assertDatabaseCount('customer_scene_edits', 0);
    }

    /** Refusals before drawing leave all of the day's pictures available. */
    public function test_a_refusal_before_any_picture_leaves_the_day_as_it_was(): void
    {
        config(['services.scene.customer_edit_per_day' => 1]);
        Http::fakeSequence(self::SERVICE)
            ->push(['detail' => 'unreadable place photo'], 422)
            ->push(['image_base64' => self::PNG_BASE64, 'model' => 'm']);

        $this->ask(['place' => $this->file('room.txt', 'hello')])->assertUnprocessable()->assertJsonPath('error_code', 'validation');
        $this->ask()->assertUnprocessable()->assertJsonPath('error_code', 'validation');
        Storage::disk('public')->move('product-images/flower-main.png', 'product-images/away.png');
        $this->ask()->assertUnprocessable()->assertJsonPath('errors.source_product_id.0', 'لا تتوفر صورة لهذا المنتج الآن. اختر منتجاً آخر.');
        Storage::disk('public')->move('product-images/away.png', 'product-images/flower-main.png');
        $main = ProductImage::query()->where('is_primary', true)->sole();
        Http::fake(['https://93.184.216.34/*' => Http::response('', 500)]);
        $main->update(['image_path' => 'https://93.184.216.34/flower.png']);
        $this->ask()->assertServiceUnavailable();
        $main->update(['image_path' => 'product-images/flower-main.png']);

        $this->ask()->assertOk();
        $this->ask()->assertTooManyRequests()->assertJsonPath('error_code', 'rate_limited');
    }

    /** Google bills nothing for these two, so neither is one of the few pictures of the day. */
    public function test_a_picture_that_google_never_drew_leaves_the_day_as_it_was(): void
    {
        config(['services.scene.customer_edit_per_day' => 1]);
        Http::fakeSequence(self::SERVICE)
            ->push(['detail' => 'upstream model refused the request'], 502)
            ->pushFailedConnection('cURL error 7: Failed to connect to scene.internal port 80')
            ->push(['image_base64' => self::PNG_BASE64, 'model' => 'm']);

        $this->ask()->assertServiceUnavailable();
        $this->ask()->assertServiceUnavailable();
        $this->ask()->assertOk();
        $this->ask()->assertTooManyRequests();
    }

    /** A possible charge to the shop no longer costs the customer a picture (#402, superseding #404). */
    public function test_only_a_picture_the_customer_can_open_counts(): void
    {
        config(['services.scene.customer_edit_per_day' => 1]);
        $warnings = [];
        Log::listen(function (MessageLogged $event) use (&$warnings) {
            if (str_contains($event->message, 'possibly billed')) {
                $warnings[] = $event->context['customer_id'];
            }
        });
        Http::fakeSequence(self::SERVICE)
            ->pushFailedConnection('cURL error 28: Operation timed out after 180000 milliseconds')
            ->push(['detail' => 'upstream model error'], 502)
            ->push(['image_base64' => 'broken'])
            ->push(['image_base64' => base64_encode(str_pad(self::png(''), SceneGenerationService::CUSTOMER_EDIT_MAX_BYTES + 1, 'x'))])
            ->push(['image_base64' => self::PNG_BASE64]);

        foreach (range(1, 4) as $attempt) {
            $this->ask()->assertServiceUnavailable();
            $this->getJson('/api/customers/scene/customer-edits')->assertJsonPath('allowance.remaining', 1)->assertJsonPath('edits', []);
            $this->assertSame(array_fill(0, $attempt, $this->customer->id), $warnings);
        }
        $this->ask()->assertOk();
        $this->ask()->assertTooManyRequests();
    }

    public function test_an_old_failure_cannot_refund_the_next_days_picture(): void
    {
        config(['services.scene.customer_edit_per_day' => 2]);
        $calls = 0;
        Http::fake([self::SERVICE => function () use (&$calls) {
            if (++$calls === 2) {
                $this->travel(2)->minutes();
                $this->ask(['prompt' => 'new day'])->assertOk();

                return Http::response([], 422);
            }

            return Http::response(['image_base64' => self::PNG_BASE64]);
        }]);
        $this->ask()->assertOk();
        $this->travel(1439)->minutes();
        $this->signInPortal($this->customer->user);
        $this->ask(['prompt' => 'old day'])->assertServiceUnavailable();
        $this->getJson('/api/customers/scene/customer-edits')->assertJsonPath('allowance.remaining', 1);
        $this->ask()->assertOk();
        $this->ask()->assertTooManyRequests();
        $this->assertSame(4, $calls);
    }

    public function test_a_refused_first_picture_does_not_start_the_day(): void
    {
        $this->freezeSecond();
        Http::fakeSequence(self::SERVICE)->push([], 401)->push(['image_base64' => self::PNG_BASE64]);
        $this->ask()->assertServiceUnavailable();
        $this->travel(2)->hours();
        $this->ask()->assertOk();
        $this->getJson('/api/customers/scene/customer-edits')->assertJsonPath('allowance.resets_at', now()->addDay()->toISOString());
    }

    public static function saves(): array
    {
        return ['file' => [true, false], 'record' => [false, false], 'disk full' => [true, true], 'record refused' => [false, true]];
    }

    #[DataProvider('saves')]
    public function test_the_picture_is_saved_again_without_drawing_again(bool $file, bool $permanent): void
    {
        config(['services.scene.customer_edit_per_day' => 1]);
        $this->serviceDraws();
        $tries = 0;
        $disk = Storage::disk('public');
        if ($file) {
            $failing = \Mockery::mock($disk);
            $failing->shouldReceive('put')->andReturnUsing(function ($path, $bytes) use ($disk, &$tries, $permanent) {
                return ++$tries > 1 && ! $permanent && $disk->put($path, $bytes);
            });
            Storage::set('public', $failing);
        } else {
            CustomerSceneEdit::creating(function () use (&$tries, $permanent) {
                if (++$tries === 1 || $permanent) {
                    throw new \RuntimeException('write failed');
                }
            });
        }
        $this->ask()->assertStatus($permanent ? 503 : 200);
        Http::assertSentCount(1);
        $this->assertGreaterThanOrEqual(2, $tries);
        $this->assertCount($permanent ? 0 : 1, $disk->allFiles(SceneGenerationService::STORAGE_DIRECTORY));
        $this->getJson('/api/customers/scene/customer-edits')->assertJsonCount($permanent ? 0 : 1, 'edits')
            ->assertJsonPath('allowance.remaining', $permanent ? 1 : 0);
    }

    public function test_a_customer_has_five_pictures_a_day_and_hears_when_the_next_one_is_possible(): void
    {
        $this->freezeSecond();
        config(['services.scene.customer_edit_per_day' => $this->usualPicturesADay()]);
        $this->serviceDraws();
        $left = fn (): TestResponse => $this->getJson('/api/customers/scene/customer-edits')->assertOk();
        $left()->assertJsonPath('allowance', ['daily_limit' => 5, 'remaining' => 5, 'resets_at' => null]);

        $first = now();
        $this->ask()->assertOk();
        // The 24 hours begin with the first picture, not at midnight.
        $this->travel(3)->hours();
        foreach (range(2, 5) as $_) {
            $this->ask()->assertOk();
        }

        $over = ['daily_limit' => 5, 'remaining' => 0, 'resets_at' => $first->copy()->addDay()->toISOString()];
        $left()->assertJsonPath('allowance', $over);
        $this->ask()->assertTooManyRequests()
            ->assertHeader('Retry-After', 21 * 3600)
            ->assertExactJson(['error_code' => 'rate_limited', 'message' => 'كثرة المحاولات. حاول مرة أخرى بعد قليل.', 'allowance' => $over]);
        Http::assertSentCount(5);

        $this->travel(21)->hours();
        $this->ask()->assertOk();
    }

    /** The other limit is over in a minute, and says nothing about the day. */
    public function test_too_many_in_a_minute_is_not_the_limit_of_the_day(): void
    {
        config(['services.scene.customer_edit_per_minute' => 1]);
        $this->serviceDraws();

        $this->ask()->assertOk();
        $this->ask()->assertTooManyRequests()->assertJsonPath('error_code', 'rate_limited')->assertJsonMissingPath('allowance');
    }

    public function test_an_unconfigured_service_spends_no_picture_and_gets_no_photo(): void
    {
        $this->serviceDraws();
        config(['services.scene.customer_edit_per_day' => 1, 'services.scene.url' => '']);
        $this->ask()->assertServiceUnavailable();
        $this->getJson('/api/customers/scene/customer-edits')->assertJsonPath('allowance.remaining', 1);

        Http::assertNothingSent();
    }

    public function test_a_missing_service_key_spends_no_picture_and_sends_no_photo(): void
    {
        $this->serviceDraws();
        config(['services.scene.customer_edit_per_day' => 1, 'services.scene.api_key' => '']);
        $this->ask()->assertServiceUnavailable();
        Http::assertNothingSent();
        $this->getJson('/api/customers/scene/customer-edits')->assertJsonPath('allowance.remaining', 1);
    }

    public function test_any_other_refusal_of_the_service_is_no_fault_of_the_customer(): void
    {
        Http::fakeSequence(self::SERVICE)->push([], 401)->push(['detail' => 'prompt too long'], 422);

        $this->ask()->assertServiceUnavailable();
        $this->ask()->assertServiceUnavailable()->assertJsonPath('message', SceneController::UNAVAILABLE_MESSAGE);
        $this->getJson('/api/customers/scene/customer-edits')->assertJsonPath('allowance.remaining', 100);
    }

    public function test_the_photo_of_the_place_is_neither_kept_nor_logged(): void
    {
        $logged = '';
        Log::listen(function (MessageLogged $line) use (&$logged): void {
            $logged .= $line->message.json_encode($line->context, JSON_UNESCAPED_UNICODE | JSON_PARTIAL_OUTPUT_ON_ERROR).PHP_EOL;
        });
        $wish = 'فوق خزانة أمي';
        $outcomes = [200, 503, 503, 503, 422];
        Http::fakeSequence(self::SERVICE)
            ->push(['image_base64' => self::PNG_BASE64, 'model' => 'm'])
            ->push(['detail' => 'upstream model error'], 502)
            ->pushFailedConnection('cURL error 28: timed out')
            ->push(['image_base64' => base64_encode('no picture')])
            ->push(['detail' => 'unreadable place photo'], 422);

        foreach ($outcomes as $status) {
            $this->assertSame($status, $this->ask(['prompt' => $wish])->status());
        }

        $edit = CustomerSceneEdit::query()->sole();
        // The two photos of the product were there before; the picture is the only new file.
        $this->assertEqualsCanonicalizing(['product-images/flower-main.png', 'product-images/flower-side.png', $edit->image_path], Storage::disk('public')->allFiles());
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertDatabaseCount('jobs', 0);
        $everything = $logged.json_encode(DB::table('customer_scene_edits')->get(), JSON_UNESCAPED_UNICODE).json_encode(DB::table('failed_jobs')->get());
        $this->assertNotSame('', $logged);
        $this->assertStringNotContainsString(self::PLACE_MARK, $everything);
        $this->assertStringNotContainsString('room-of-rama', $everything);
        $this->assertStringNotContainsString($wish, $logged);
    }

    public function test_both_ways_share_the_limits_of_the_customer(): void
    {
        config(['services.scene.customer_edit_per_minute' => 2]);
        $this->serviceDraws();

        $this->ask()->assertOk();
        $this->ask(['place' => null, 'image' => $this->file('mine.png', self::png('mine')), 'prompt' => 'on a table', 'source_type' => 'upload', 'source_product_id' => null])->assertOk();
        $this->ask()->assertTooManyRequests()->assertJsonPath('error_code', 'rate_limited')->assertHeader('Retry-After');

        Http::assertSentCount(2);
    }

    public function test_without_a_place_the_request_to_the_service_is_the_old_one(): void
    {
        $this->serviceDraws();
        $mine = $this->file('mine.png', self::png('mine'));

        $this->ask(['place' => null, 'image' => $mine, 'prompt' => 'on a table'])->assertOk();

        Http::assertSent(fn (Request $request): bool => array_column($request->data(), 'contents', 'name') === ['prompt' => 'on a table', 'image' => self::png('mine')]
            || array_column($request->data(), 'contents', 'name') === ['image' => self::png('mine'), 'prompt' => 'on a table']);
        foreach (['image' => 'يرجى اختيار صورة.', 'prompt' => 'يرجى كتابة وصف التعديل المطلوب.'] as $field => $message) {
            $this->ask(['place' => null, 'image' => $mine, 'prompt' => 'on a table', 'source_type' => 'upload', $field => null])->assertUnprocessable()->assertJsonPath("errors.{$field}", [$message]);
        }
    }

    /**
     * @param  array<string, mixed>  $fields  null leaves one out
     * @return TestResponse<JsonResponse>
     */
    private function ask(array $fields = []): TestResponse
    {
        return $this->post('/api/customers/scene/customer-edit', array_filter($fields + [
            'place' => $this->place(), 'source_type' => 'catalog', 'source_product_id' => (string) $this->product->id,
        ], fn (mixed $value): bool => $value !== null), ['Accept' => 'application/json']);
    }

    /** What the shop gives where nobody has set another number: a developer's own `.env` does not count here. */
    private function usualPicturesADay(): int
    {
        $name = 'SCENE_CUSTOMER_EDIT_PER_DAY';
        $own = [$_ENV[$name] ?? null, $_SERVER[$name] ?? null, getenv($name)];
        unset($_ENV[$name], $_SERVER[$name]);
        putenv($name);
        try {
            return (require config_path('services.php'))['scene']['customer_edit_per_day'];
        } finally {
            if ($own[0] !== null) {
                $_ENV[$name] = $own[0];
            }
            if ($own[1] !== null) {
                $_SERVER[$name] = $own[1];
            }
            if ($own[2] !== false) {
                putenv("{$name}={$own[2]}");
            }
        }
    }

    private function serviceDraws(): void
    {
        Http::fake([self::SERVICE => Http::response(['image_base64' => self::PNG_BASE64, 'model' => 'm'])]);
    }

    private function picture(string $path, string $mark, int $sort, bool $primary = false): void
    {
        Storage::disk('public')->put($path, self::png($mark));
        ProductImage::query()->create(['product_id' => $this->product->id, 'image_path' => $path, 'source' => 'uploaded', 'is_primary' => $primary, 'sort_order' => $sort]);
    }

    /** A photo of the place, made as large as the test needs while it runs. */
    private function place(?int $bytes = null): UploadedFile
    {
        $photo = self::png(self::PLACE_MARK);

        return $this->file('room-of-rama.png', $bytes === null ? $photo : str_pad($photo, $bytes, "\0"));
    }

    /** A real file: Laravel's fake one takes its type from its name, and here the content decides. */
    private function file(string $name, string $content): UploadedFile
    {
        $this->files[] = $path = (string) tempnam(sys_get_temp_dir(), 'place');
        file_put_contents($path, $content);

        return new UploadedFile($path, $name, test: true);
    }

    private static function png(string $mark): string
    {
        return base64_decode(self::PNG_BASE64).$mark;
    }
}
