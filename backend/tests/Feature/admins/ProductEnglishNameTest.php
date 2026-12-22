<?php

namespace Tests\Feature\admins;

use App\Console\Commands\TranslateProductNames;
use App\Jobs\TranslateProductName;
use App\Models\Category;
use App\Models\Product;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\User;
use App\Services\shared\ProductNameTranslator;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #264: a product's name in the interface language. Staff write the Arabic name and may
 * add an English one; without it, the chatbot service translates the Arabic name on the
 * queue, and any failure leaves the saved name (ADR 0038).
 */
class ProductEnglishNameTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE_URL = 'http://chatbot.internal:18001';

    /** An 8x8 PNG; the test environment has no GD. */
    private const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.chatbot.url' => self::SERVICE_URL,
            'services.chatbot.api_key' => 'test-shared-secret',
        ]);

        Http::preventStrayRequests();
    }

    public function test_admin_saves_an_english_name_with_a_new_product_and_changes_it(): void
    {
        Http::fake();
        [, , $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($this->createAdmin());

        $id = $this->postJson('/api/admin/products', [
            'name' => 'صينية نحاس محفورة، دائرية 40 سم',
            'name_en' => '  Engraved Copper Tray, Round, 40 cm ',
            'store_id' => $store->id,
            'price' => 65,
            'quantity' => 3,
        ])->assertCreated()
            ->assertJsonPath('data.product.name_en', 'Engraved Copper Tray, Round, 40 cm')
            ->json('data.product.id');

        $this->getJson('/api/admin/products/'.$id)->assertOk()
            ->assertJsonPath('data.product.name_en', 'Engraved Copper Tray, Round, 40 cm');

        $this->putJson('/api/admin/products/'.$id, ['name_en' => 'Engraved Copper Tray, Round, 30 cm'])
            ->assertOk()
            ->assertJsonPath('data.product.name_en', 'Engraved Copper Tray, Round, 30 cm');

        // A product with a staff-written English name is never sent for translation.
        Http::assertNothingSent();

        // An empty field removes the English name, so the Arabic name goes to translation.
        $this->putJson('/api/admin/products/'.$id, ['name_en' => ''])
            ->assertOk()
            ->assertJsonPath('data.product.name_en', null);
        Http::assertSentCount(1);
    }

    public function test_the_add_window_saves_the_english_name_of_a_new_card(): void
    {
        Http::fake();
        Storage::fake('public');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();
        $this->signInPortal($this->createAdmin());
        $card = [
            'store_id' => $warehouse->id,
            'quantity' => 2,
            'name' => 'مرآة موزاييك خشبية، 60 سم',
            'name_en' => 'Wooden Mosaic Mirror, 60 cm',
            'details' => 'خشب جوز مطعّم',
            'price' => 210,
            'images' => [UploadedFile::fake()->createWithContent('mirror.png', base64_decode(self::PNG_BASE64, true))],
        ];

        $id = $this->post('/api/admin/product-requests/direct-add', $card, ['Accept' => 'application/json'])
            ->assertCreated()
            ->json('data.request.resolved_product.id');

        $this->assertSame('Wooden Mosaic Mirror, 60 cm', Product::query()->findOrFail($id)->name_en);
        Http::assertNothingSent();

        // An existing card keeps its names: a batch of it cannot carry one.
        $this->postJson('/api/admin/product-requests/direct-add', ['store_id' => $warehouse->id, 'product_id' => $id, 'quantity' => 1, 'name_en' => 'Mirror'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('name_en');
    }

    public function test_the_english_name_is_optional_and_at_most_seventy_characters(): void
    {
        Http::fake();
        [, , $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($this->createAdmin());
        $product = ['name' => 'فانوس دمشقي نحاسي', 'store_id' => $store->id, 'price' => 79, 'quantity' => 2];

        $this->postJson('/api/admin/products', $product)->assertCreated()
            ->assertJsonPath('data.product.name_en', null);

        $this->postJson('/api/admin/products', $product + ['name_en' => str_repeat('a', 71)])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('name_en');

        $this->postJson('/api/admin/products', $product + ['name_en' => str_repeat('a', 70)])
            ->assertCreated();

        $this->postJson('/api/admin/products', $product + ['name_en' => ['Lantern']])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('name_en');

        // Latin letters and digits 0-9 only (ADR 0037).
        foreach (['فانوس نحاسي', 'Copper Lantern, ٣٥ cm', 'Лампа'] as $notLatin) {
            $this->postJson('/api/admin/products', $product + ['name_en' => $notLatin])
                ->assertUnprocessable()
                ->assertJsonValidationErrors('name_en');
        }
    }

    public function test_customers_get_the_staff_english_name(): void
    {
        Http::fake();
        $product = $this->arabicProduct('مرآة موزاييك خشبية، 60 سم', ['name_en' => 'Wooden Mosaic Mirror, 60 cm']);

        $this->assertSame('Wooden Mosaic Mirror, 60 cm', $this->customerProduct($product)['english_name']);
        Http::assertNothingSent();
    }

    public function test_an_arabic_name_without_an_english_one_is_translated_on_the_queue(): void
    {
        Http::fake([self::SERVICE_URL.'/translate/product-name' => Http::response(['name' => 'Engraved Copper Tray, Round, 40 cm'])]);

        $product = $this->arabicProduct('صينية نحاس محفورة، دائرية 40 سم');

        $this->assertSame('Engraved Copper Tray, Round, 40 cm', $this->customerProduct($product)['english_name']);
        Http::assertSent(fn (Request $request): bool => $request->url() === self::SERVICE_URL.'/translate/product-name'
            && $request->hasHeader('X-API-Key', 'test-shared-secret')
            && $request['name'] === 'صينية نحاس محفورة، دائرية 40 سم');
        // The automatic translation is not the staff field: the product form stays empty.
        $this->assertNull($product->fresh()->name_en);
    }

    public function test_saving_a_product_does_not_wait_for_the_translation(): void
    {
        Queue::fake();
        [, , $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($this->createAdmin());

        $this->postJson('/api/admin/products', ['name' => 'فانوس دمشقي نحاسي', 'store_id' => $store->id, 'price' => 79, 'quantity' => 2])
            ->assertCreated()
            ->assertJsonPath('data.product.name_en', null);

        Queue::assertPushed(TranslateProductName::class, 1);
    }

    /** @return array<string, array{0: \Closure(): mixed}> */
    public static function failedTranslations(): array
    {
        return [
            'the service answers 503' => [fn () => Http::response(['detail' => ['code' => 'provider_unavailable']], 503)],
            'the service is unreachable' => [fn () => throw new ConnectionException('refused')],
            'the answer has no name' => [fn () => Http::response(['name' => ''])],
            'the answer is still Arabic' => [fn () => Http::response(['name' => 'صينية نحاس'])],
            'the answer is longer than a name' => [fn () => Http::response(['name' => str_repeat('Tray ', 15)])],
            'the answer has Eastern digits' => [fn () => Http::response(['name' => 'Copper Tray, ٤٠ cm'])],
            'the answer has two lines' => [fn () => Http::response(['name' => "Copper Tray\nA lovely gift"])],
            'the answer is in another script' => [fn () => Http::response(['name' => 'Медный поднос'])],
            'the service says it is not a name' => [fn () => Http::response(['detail' => ['code' => 'translation_unusable']], 502)],
        ];
    }

    #[DataProvider('failedTranslations')]
    public function test_a_failed_translation_leaves_the_saved_name(\Closure $answer): void
    {
        Http::fake([self::SERVICE_URL.'/translate/product-name' => $answer]);

        $product = $this->arabicProduct('صينية نحاس محفورة، دائرية 40 سم');

        $payload = $this->customerProduct($product);
        $this->assertNull($payload['english_name']);
        $this->assertSame('صينية نحاس محفورة، دائرية 40 سم', $payload['name']);
    }

    public function test_an_english_name_that_reads_like_the_failure_marker_is_kept(): void
    {
        Http::fake([self::SERVICE_URL.'/translate/product-name' => Http::response(['name' => 'unusable'])]);

        $product = $this->arabicProduct('أداة غير قابلة للاستعمال');

        $this->assertSame('unusable', $this->customerProduct($product)['english_name']);
        $this->assertNull($product->fresh()->name_en_auto_failed_source);
    }

    public function test_an_answer_that_is_not_a_name_is_not_asked_again_until_the_name_changes(): void
    {
        Http::fakeSequence(self::SERVICE_URL.'/translate/product-name')
            ->push(['name' => 'صينية نحاس'])
            ->push(['detail' => ['code' => 'translation_unusable']], 502)
            ->push(['name' => 'Copper Lantern']);
        $product = $this->arabicProduct('صينية نحاس');
        $this->assertSame('صينية نحاس', $product->fresh()->name_en_auto_failed_source);

        // Neither the hourly run nor another save asks the model about the same name again.
        $this->artisan(TranslateProductNames::class)->assertSuccessful();
        $product->fresh()->update(['amount' => 9]);
        Http::assertSentCount(1);

        // A rename is a new name.
        $product->fresh()->update(['name' => 'فانوس نحاس']);
        Http::assertSentCount(2);
        $this->assertSame('فانوس نحاس', $product->fresh()->name_en_auto_failed_source, 'The service said the answer was not one name.');

        $product->fresh()->update(['name' => 'فانوس نحاس كبير']);
        $this->assertSame('Copper Lantern', $this->customerProduct($product)['english_name']);
        $this->assertNull($product->fresh()->name_en_auto_failed_source);
    }

    public function test_a_service_failure_is_asked_again_by_the_hourly_run(): void
    {
        Http::fakeSequence(self::SERVICE_URL.'/translate/product-name')
            ->push(['detail' => ['code' => 'provider_unavailable']], 503)
            ->push(['name' => 'Copper Tray']);
        $product = $this->arabicProduct('صينية نحاس');
        $this->assertNull($product->fresh()->name_en_auto_failed_source);

        $this->artisan(TranslateProductNames::class)->assertSuccessful();

        $this->assertSame('Copper Tray', $this->customerProduct($product)['english_name']);
    }

    public function test_the_hourly_run_is_scheduled(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->first(fn ($event): bool => str_contains((string) $event->command, 'products:translate-names'));

        $this->assertNotNull($event);
        $this->assertSame('0 * * * *', $event->expression);
    }

    public function test_renaming_the_arabic_name_drops_the_old_translation_and_translates_the_new_name(): void
    {
        Http::fakeSequence(self::SERVICE_URL.'/translate/product-name')
            ->push(['name' => 'Copper Tray'])
            ->push(['name' => 'Copper Lantern']);
        $product = $this->arabicProduct('صينية نحاس');
        $this->assertSame('Copper Tray', $this->customerProduct($product)['english_name']);

        $product->fresh()->update(['name' => 'فانوس نحاس']);

        $this->assertSame('Copper Lantern', $this->customerProduct($product)['english_name']);
    }

    public function test_a_translation_finished_after_a_rename_is_not_kept(): void
    {
        Queue::fake();
        $product = $this->arabicProduct('صينية نحاس');
        // Staff rename the product while the service is still translating the old name.
        Http::fake([self::SERVICE_URL.'/translate/product-name' => function () use ($product) {
            DB::table('products')->where('id', $product->id)->update(['name' => 'فانوس نحاس']);

            return Http::response(['name' => 'Copper Tray']);
        }]);

        (new TranslateProductName($product->id))->handle(app(ProductNameTranslator::class));

        $this->assertNull(Product::query()->findOrFail($product->id)->name_en_auto);
        $this->assertNull($this->customerProduct($product)['english_name']);
    }

    public function test_a_translation_kept_for_an_older_name_is_never_shown(): void
    {
        Queue::fake();
        $product = $this->arabicProduct('فانوس نحاس');
        DB::table('products')->where('id', $product->id)->update(['name_en_auto' => 'Copper Tray', 'name_en_auto_source' => 'صينية نحاس']);

        $this->assertNull($this->customerProduct($product)['english_name']);
    }

    public function test_other_saves_and_non_arabic_names_queue_nothing(): void
    {
        Queue::fake();
        [, , $store] = $this->createStoreManagerWithStore();
        // The demo catalog's names are English already (CatalogSeeder).
        $this->createProduct($store, 'Mosaic Mirror');
        Queue::assertNothingPushed();

        $product = $this->arabicProduct('صينية نحاس');
        Queue::assertPushed(TranslateProductName::class, 1);

        $product->fresh()->update(['amount' => 4]);
        Queue::assertPushed(TranslateProductName::class, 1);
    }

    public function test_nothing_is_queued_without_the_chatbot_service_or_its_key(): void
    {
        Queue::fake();
        config(['services.chatbot.url' => '']);
        $this->arabicProduct('صينية نحاس');

        config(['services.chatbot.url' => self::SERVICE_URL, 'services.chatbot.api_key' => '']);
        $this->arabicProduct('فانوس نحاس');

        Queue::assertNothingPushed();
    }

    public function test_the_command_queues_every_arabic_name_still_without_an_english_one(): void
    {
        Queue::fake();
        [, , $store] = $this->createStoreManagerWithStore();
        $missing = $this->createProduct($store, 'صينية نحاس');
        $this->createProduct($store, 'فانوس نحاس')->forceFill(['name_en' => 'Copper Lantern'])->saveQuietly();
        $this->createProduct($store, 'Mosaic Mirror');
        Queue::fake();

        $this->artisan(TranslateProductNames::class)->assertSuccessful();

        Queue::assertPushed(TranslateProductName::class, 1);
        Queue::assertPushed(TranslateProductName::class, fn (TranslateProductName $job): bool => $job->productId === $missing->id);
    }

    /** The English QR label reads both names from each role's own product list (#375). */
    public function test_every_staff_product_list_carries_the_english_names_of_the_label(): void
    {
        Http::fake();
        [$manager, , $branch] = $this->createStoreManagerWithStore('labels@example.com', 'Label Branch');
        $category = Category::query()->create(['name' => 'نحاسيات', 'name_en' => 'Copperware']);
        $product = $this->createProduct($branch, 'صينية نحاس');
        $product->update(['name_en' => 'Copper Tray', 'category_id' => $category->id]);
        $plain = $this->createProduct($branch, 'علبة صدف');

        foreach ([
            [$this->createAdmin('labels-admin@example.com'), '/api/admin/products'],
            [$manager, '/api/store-manager/products'],
            [$this->createOnlineManager(), '/api/online-manager/products'],
        ] as [$actor, $list]) {
            $this->signInPortal($actor);
            $rows = collect($this->getJson($list)->assertOk()->json('data.products'))->keyBy('id');
            $this->assertSame(['Copper Tray', 'Copperware'], [$rows[$product->id]['english_name'], $rows[$product->id]['category_english_name']], $list);
            $this->assertNull($rows[$plain->id]['english_name'], $list);
        }
    }

    public function test_a_request_line_carries_the_english_name_for_the_admin_board(): void
    {
        Http::fake();
        [$user] = $this->createCustomer('english-line@example.com');
        $product = $this->arabicProduct('مرآة موزاييك خشبية، 60 سم', ['name_en' => 'Wooden Mosaic Mirror, 60 cm']);
        $this->signInPortal($user);

        $id = $this->postJson('/api/customers/special-orders', [
            'type' => 'custom',
            'lines' => [['product_id' => $product->id, 'quantity' => 1, 'description' => null]],
            'budget' => 200,
        ])->assertCreated()
            ->assertJsonPath('data.special_order.items.0.product.english_name', 'Wooden Mosaic Mirror, 60 cm')
            ->json('data.special_order.id');

        $this->signInPortal($this->createAdmin());
        $this->getJson('/api/admin/special-requests/'.$id)->assertOk()
            ->assertJsonPath('data.request.items.0.product.name', 'مرآة موزاييك خشبية، 60 سم')
            ->assertJsonPath('data.request.items.0.product.english_name', 'Wooden Mosaic Mirror, 60 cm');
    }

    /** #337: the staff marketing scene catalog shows each product's name in English from the admin list. */
    public function test_the_admin_product_list_carries_the_english_name_to_show(): void
    {
        Queue::fake();
        $written = $this->arabicProduct('صينية نحاس محفورة', ['name_en' => 'Engraved Copper Tray']);
        $translated = $this->arabicProduct('فانوس دمشقي');
        DB::table('products')->where('id', $translated->id)->update(['name_en_auto' => 'Damascene Lantern', 'name_en_auto_source' => 'فانوس دمشقي']);
        $untranslated = $this->arabicProduct('مرآة موزاييك');
        $this->signInPortal($this->createAdmin());

        $products = collect($this->getJson('/api/admin/products')->assertOk()->json('data.products'))->keyBy('id');

        $this->assertSame('Engraved Copper Tray', $products[$written->id]['english_name']);
        $this->assertSame('Damascene Lantern', $products[$translated->id]['english_name']);
        // The staff field stays what staff wrote: the automatic translation is never shown as theirs.
        $this->assertNull($products[$translated->id]['name_en']);
        $this->assertArrayHasKey('english_name', $products[$untranslated->id]);
        $this->assertNull($products[$untranslated->id]['english_name']);
    }

    /** #337 / #347: the online manager's scene catalog shows each product's name in English from their own list. */
    public function test_the_online_manager_product_list_carries_the_english_name_to_show(): void
    {
        Queue::fake();
        $written = $this->arabicProduct('صينية نحاس محفورة', ['name_en' => 'Engraved Copper Tray']);
        $translated = $this->arabicProduct('فانوس دمشقي');
        DB::table('products')->where('id', $translated->id)->update(['name_en_auto' => 'Damascene Lantern', 'name_en_auto_source' => 'فانوس دمشقي']);
        $untranslated = $this->arabicProduct('مرآة موزاييك');
        $this->signInPortal($this->createOnlineManager());

        $products = collect($this->getJson('/api/online-manager/products')->assertOk()->json('data.products'))->keyBy('id');

        $this->assertSame('Engraved Copper Tray', $products[$written->id]['english_name']);
        $this->assertSame('Damascene Lantern', $products[$translated->id]['english_name']);
        $this->assertSame('فانوس دمشقي', $products[$translated->id]['name']);
        $this->assertArrayHasKey('english_name', $products[$untranslated->id]);
        $this->assertNull($products[$untranslated->id]['english_name']);
    }

    private function createOnlineManager(): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'email' => 'online-english-name@example.com',
            'password' => 'password123',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $profile = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        Store::query()->where('system_key', 'online-store')->update(['store_manager_id' => $profile->id]);

        return $user;
    }

    /** @param  array<string, mixed>  $attributes */
    private function arabicProduct(string $name, array $attributes = []): Product
    {
        [, , $store] = $this->createStoreManagerWithStore('english-name-'.uniqid().'@example.com');
        $category = Category::query()->firstOrCreate(['name' => 'Handmade Decor']);

        return Product::query()->create([
            'category_id' => $category->id,
            'name' => $name,
            'old_price' => 150,
            'new_price' => 120,
            'amount' => 6,
            'status' => 'available',
        ] + $attributes);
    }

    /** @return array<string, mixed> */
    private function customerProduct(Product $product): array
    {
        $products = collect($this->getJson('/api/customers/products')->assertOk()->json('data.products'));
        $payload = $products->firstWhere('id', $product->id);
        $this->assertIsArray($payload);
        // Customers get the name to show; the staff field and the stored translation stay inside.
        $this->assertArrayNotHasKey('name_en', $payload);
        $this->assertArrayNotHasKey('name_en_auto', $payload);
        $this->assertArrayNotHasKey('name_en_auto_source', $payload);

        return $payload;
    }
}
