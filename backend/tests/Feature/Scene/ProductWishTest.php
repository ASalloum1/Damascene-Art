<?php

namespace Tests\Feature\Scene;

use App\Models\Customer;
use App\Models\CustomerSceneEdit;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\Store;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\UploadedFile;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** A picture of a product of the shop as a customer wishes it (#402): with a name on it, or changed in another way. */
class ProductWishTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE = 'http://scene.internal/product-wish';

    /** An 8x8 PNG; the test environment has no GD, so UploadedFile::fake()->image() is unavailable. */
    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    private const WISH = 'بدي اسم ليان محفور ليزر عالغطا';

    private Customer $customer;

    private Store $store;

    private Product $product;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.scene.url' => 'http://scene.internal', 'services.scene.api_key' => 'test-scene-secret',
            'services.scene.customer_edit_per_minute' => 50, 'services.scene.customer_edit_per_day' => 100,
        ]);
        Http::preventStrayRequests();
        Storage::fake('public');

        [, , $this->store] = $this->createStoreManagerWithStore();
        $this->product = $this->createProduct($this->store, 'صندوق مربّع بزهور الصدف الأبيض');
        $this->picture('product-images/side.png', 'side', sort: 0);
        $this->picture('product-images/main.png', 'main', sort: 1, primary: true);
        [$user, $this->customer] = $this->createCustomer();
        $this->signInPortal($user);
    }

    public function test_the_service_gets_the_products_own_photo_and_the_wish(): void
    {
        $this->serviceDraws();

        $answer = $this->ask(['prompt' => self::WISH])->assertOk();

        $this->assertSame(['id', 'image_url'], array_keys($answer->json()));
        Http::assertSentCount(1);
        Http::assertSent(function (Request $request): bool {
            $parts = collect($request->data())->keyBy('name');
            // The gallery's main photo as it was uploaded, not one of its small copies.
            $this->assertSame(self::png('main'), $parts['image']['contents']);
            $this->assertSame('image/png', $parts['image']['headers']['Content-Type']);
            $this->assertSame(['prompt' => self::WISH, 'text' => '', 'hand' => '', 'craft' => ''], $parts->except('image')->map(fn (array $part): string => $part['contents'])->all());

            return $request->url() === self::SERVICE && $request->hasHeader('X-API-Key', 'test-scene-secret');
        });
        $edit = CustomerSceneEdit::query()->sole();
        $this->assertSame([$this->customer->id, self::WISH, 'wish', 'catalog', $this->product->id], [$edit->customer_id, $edit->prompt, $edit->purpose, $edit->source_type, $edit->source_product_id]);
    }

    public function test_the_name_the_hand_and_the_craft_go_along(): void
    {
        $this->serviceDraws();

        $this->ask(['prompt' => 'هدية', 'text' => "  رؤى \n وآية ", 'hand' => 'ruqaa', 'craft' => 'laser'])->assertOk();

        $this->assertSame(['prompt' => 'هدية', 'text' => 'رؤى وآية', 'hand' => 'ruqaa', 'craft' => 'laser'], $this->sent());
    }

    public function test_a_single_zero_is_lettering_too(): void
    {
        $this->serviceDraws();

        $this->ask(['text' => '0'])->assertOk();

        $this->assertSame('0', $this->sent()['text']);
    }

    /** The commonest wish from the assistant: a name, and nothing else to say. */
    public function test_a_name_alone_is_enough(): void
    {
        $this->serviceDraws();

        $this->ask(['text' => str_repeat('م', 60)])->assertOk();

        $this->assertSame('', $this->sent()['prompt']);
        $this->assertSame('', CustomerSceneEdit::query()->sole()->prompt);
    }

    /** @param  array<string, string>  $fields */
    #[DataProvider('refusals')]
    public function test_what_is_wrong_is_said_at_its_own_field(array $fields, string $field, string $message): void
    {
        config(['services.scene.customer_edit_per_day' => 1]);
        Http::fake();

        $this->ask($fields)
            ->assertUnprocessable()
            ->assertExactJson(['error_code' => 'validation', 'message' => $message, 'errors' => [$field => [$message]]]);

        Http::assertNothingSent();
        $this->assertDatabaseCount('customer_scene_edits', 0);
        $this->getJson('/api/customers/scene/customer-edits')->assertJsonPath('allowance.remaining', 1);
    }

    /** @return array<string, array{array<string, string>, string, string}> */
    public static function refusals(): array
    {
        $nothing = 'يرجى كتابة وصف التعديل المطلوب.';

        return [
            'nothing is wished' => [[], 'prompt', $nothing],
            'only spaces' => [['prompt' => "  \n ", 'text' => ' '], 'prompt', $nothing],
            'a hand and a craft without a word' => [['hand' => 'kufi', 'craft' => 'shell'], 'prompt', $nothing],
            'a wish over 1000 letters' => [['prompt' => str_repeat('م', 1001)], 'prompt', 'الوصف أطول من 1000 حرف.'],
            'a name over 60 letters' => [['text' => str_repeat('م', 61)], 'text', 'الاسم أو الكتابة أطول من 60 حرفاً.'],
            'an unknown hand' => [['text' => 'نور', 'hand' => 'thuluth'], 'hand', 'شكل الخط غير معروف.'],
            'an unknown craft' => [['text' => 'نور', 'craft' => 'gold'], 'craft', 'طريقة الكتابة غير معروفة.'],
            'a product that is not there' => [['prompt' => 'أسود', 'source_product_id' => '99999'], 'source_product_id', 'المنتج المختار غير موجود.'],
        ];
    }

    /** @param  array<string, string>  $fields */
    #[DataProvider('wordsOnTile')]
    public function test_no_words_are_put_on_painted_tile(array $fields, string $field): void
    {
        config(['services.scene.customer_edit_per_day' => 1]);
        Http::fake();
        $this->product->category->update(['name' => 'فازات قيشاني']);
        $message = 'القيشاني لا يُحفر، لذلك لا نضع عليه اسماً ولا كتابة. نضعهما على الخشب أو النحاس.';

        $this->ask($fields)
            ->assertUnprocessable()
            ->assertExactJson(['error_code' => 'scene.no_words_on_tile', 'message' => $message, 'errors' => [$field => [$message]]]);

        Http::assertNothingSent();
        $this->assertDatabaseCount('customer_scene_edits', 0);
        $this->getJson('/api/customers/scene/customer-edits')->assertJsonPath('allowance.remaining', 1);
    }

    /** @return array<string, array{array<string, string>, string}> */
    public static function wordsOnTile(): array
    {
        return [
            'a name' => [['text' => 'نور'], 'text'],
            'a name beside another wish' => [['prompt' => 'لون أخضر', 'text' => 'نور'], 'text'],
            'a wish for a name' => [['prompt' => 'اكتبوا اسم نور على الفازة'], 'prompt'],
        ];
    }

    public function test_shell_is_refused_on_copper_before_a_picture_is_spent(): void
    {
        $this->product->update(['name' => 'صينية نحاس']);
        $this->serviceDraws();

        $this->ask(['text' => 'نور', 'craft' => 'shell'])->assertUnprocessable()->assertJsonValidationErrors('craft');

        Http::assertNothingSent();
        $this->getJson('/api/customers/scene/customer-edits')->assertJsonPath('allowance.remaining', 100);
    }

    #[TestWith([['text' => 'نور']])]
    #[TestWith([['prompt' => 'اكتبوا اسم نور']])]
    public function test_lettering_on_copper_does_not_default_to_shell(array $fields): void
    {
        $this->product->update(['name' => 'صينية نحاس']);
        $this->serviceDraws();

        $this->ask($fields)->assertOk();

        $this->assertSame('laser', $this->sent()['craft']);
    }

    public function test_painted_tile_can_be_changed_in_another_way(): void
    {
        $this->serviceDraws();
        $this->product->category->update(['name' => 'فازات قيشاني']);

        $this->postJson('/api/customers/products/details', ['product_id' => $this->product->id])->assertJsonPath('data.product.lettering', 'none');
        $this->ask(['prompt' => 'لون أخضر، بدون كتابة'])->assertOk();

        $this->assertSame('لون أخضر، بدون كتابة', $this->sent()['prompt']);
    }

    /** The name belongs to a picture of the product itself: nowhere else would anybody read it. */
    public function test_a_name_goes_with_no_photo_of_the_customer(): void
    {
        Http::fake();

        foreach (['image', 'place'] as $photo) {
            $this->ask(['prompt' => 'هنا', 'text' => 'نور', $photo => UploadedFile::fake()->createWithContent('mine.png', self::png('mine'))])
                ->assertUnprocessable()->assertJsonPath('errors', ['text' => ['الكتابة على المنتج لا تُرسَل مع صورة منك.']]);
        }

        Http::assertNothingSent();
    }

    public function test_a_product_without_a_usable_photo_is_refused_and_costs_nothing(): void
    {
        config(['services.scene.customer_edit_per_day' => 1]);
        Http::fakeSequence(self::SERVICE)
            ->push(['detail' => 'unreadable product photo'], 422)
            ->push(['image_base64' => self::PNG_BASE64, 'model' => 'm']);
        $noPhoto = 'لا تتوفر صورة لهذا المنتج الآن. اختر منتجاً آخر.';

        $this->ask(['prompt' => 'أسود'])->assertUnprocessable()->assertJsonPath('errors', ['source_product_id' => [$noPhoto]]);
        Storage::disk('public')->move('product-images/main.png', 'product-images/away.png');
        $this->ask(['prompt' => 'أسود'])->assertUnprocessable()->assertJsonPath('errors', ['source_product_id' => [$noPhoto]]);
        Storage::disk('public')->move('product-images/away.png', 'product-images/main.png');

        $this->ask(['prompt' => 'أسود'])->assertOk();
        $this->ask(['prompt' => 'أسود'])->assertTooManyRequests();
    }

    public function test_a_wish_and_a_room_share_the_five_of_the_day(): void
    {
        config(['services.scene.customer_edit_per_day' => 2]);
        Http::fake(['http://scene.internal/*' => Http::response(['image_base64' => self::PNG_BASE64, 'model' => 'm'])]);

        $this->ask(['prompt' => 'أسود'])->assertOk();
        $this->ask(['place' => UploadedFile::fake()->createWithContent('room.png', self::png('room'))])->assertOk();
        $this->ask(['text' => 'نور'])->assertTooManyRequests()->assertJsonPath('allowance.remaining', 0);

        Http::assertSentCount(2);
    }

    /** While one picture is drawn, the same wish is refused. Another letter in the name, or another craft, is another picture. */
    public function test_the_same_wish_is_not_paid_for_twice_and_another_name_is_another_wish(): void
    {
        $wish = ['prompt' => 'هدية', 'text' => 'ليان', 'hand' => 'naskh', 'craft' => 'shell'];
        $during = [];
        $statuses = [];
        Http::fake([self::SERVICE => function () use (&$during, &$statuses) {
            // The service is asked while the first press holds its place; the inner ones come from another tab.
            if ($next = array_shift($during)) {
                $statuses[] = $this->ask($next)->status();
            }

            return Http::response(['image_base64' => self::PNG_BASE64, 'model' => 'm']);
        }]);

        foreach ([$wish, ['text' => 'لبان'] + $wish, ['hand' => 'kufi'] + $wish, ['craft' => 'laser'] + $wish, ['prompt' => 'هدية لأمي'] + $wish] as $next) {
            $during = [$next];
            $this->ask($wish)->assertOk();
        }

        $this->assertSame([409, 200, 200, 200, 200], $statuses);
    }

    /** The page of the rooms shows its own pictures: a wish among them would be taken for the room that somebody waits for. */
    public function test_wishes_have_a_list_of_their_own(): void
    {
        $other = $this->createProduct($this->store, 'صينية');
        $edit = function (string $purpose, ?int $product, string $prompt): int {
            Storage::disk('public')->put($path = "scenes/customer-edits/{$purpose}-{$prompt}.png", self::png($prompt));

            return CustomerSceneEdit::query()->create(['customer_id' => $this->customer->id, 'image_path' => $path, 'prompt' => $prompt, 'purpose' => $purpose, 'source_type' => 'catalog', 'source_product_id' => $product])->id;
        };
        $room = $edit('scene', $this->product->id, 'room');
        $mine = $edit('wish', $this->product->id, 'wish');
        $others = $edit('wish', $other->id, 'other');
        $list = fn (string $query): array => array_column($this->getJson('/api/customers/scene/customer-edits'.$query)->assertOk()->json('edits'), 'id');

        $this->assertSame([$room], $list(''));
        $this->assertSame([$others, $mine], $list('?purpose=wish'));
        $this->assertSame([$mine], $list("?purpose=wish&product={$this->product->id}"));
        $this->assertSame([], $list('?purpose=wish&product=0'));
        $this->getJson('/api/customers/scene/customer-edits?purpose=wish')->assertJsonPath('allowance.daily_limit', 100);
        $this->getJson('/api/customers/scene/customer-edits?purpose=all')->assertUnprocessable()->assertJsonValidationErrors('purpose');
        $this->getJson('/api/customers/scene/customer-edits?product=first')->assertUnprocessable()->assertJsonValidationErrors('product');
    }

    public function test_no_log_holds_the_wish_or_the_name(): void
    {
        $logged = '';
        Log::listen(function (MessageLogged $line) use (&$logged): void {
            $logged .= $line->message.json_encode($line->context, JSON_UNESCAPED_UNICODE | JSON_PARTIAL_OUTPUT_ON_ERROR).PHP_EOL;
        });
        Http::fakeSequence(self::SERVICE)
            ->push(['detail' => 'upstream model error'], 502)
            ->pushFailedConnection('cURL error 28: timed out')
            ->push(['image_base64' => base64_encode('no picture')]);

        foreach (range(1, 3) as $_) {
            $this->ask(['prompt' => 'لخزانة أمي', 'text' => 'رؤى'])->assertServiceUnavailable();
        }

        $this->assertNotSame('', $logged);
        $this->assertStringNotContainsString('أمي', $logged);
        $this->assertStringNotContainsString('رؤى', $logged);
    }

    /**
     * @param  array<string, mixed>  $fields
     * @return TestResponse<JsonResponse>
     */
    private function ask(array $fields = []): TestResponse
    {
        return $this->post('/api/customers/scene/customer-edit', $fields + ['source_type' => 'catalog', 'source_product_id' => (string) $this->product->id], ['Accept' => 'application/json']);
    }

    /** @return array<string, string> what the service got beside the photo */
    private function sent(): array
    {
        return collect(Http::recorded()->sole()[0]->data())->keyBy('name')->except('image')->map(fn (array $part): string => $part['contents'])->all();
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

    private static function png(string $mark): string
    {
        return base64_decode(self::PNG_BASE64).$mark;
    }
}
