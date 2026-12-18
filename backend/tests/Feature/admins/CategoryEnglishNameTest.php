<?php

namespace Tests\Feature\admins;

use App\Console\Commands\TranslateCategoryNames;
use App\Jobs\TranslateCategoryName;
use App\Models\Category;
use App\Models\Product;
use App\Services\shared\CategoryNameTranslator;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #327: a category's name in the interface language. Staff write the Arabic name and may
 * add an English one; without it, the chatbot service translates the Arabic name on the
 * queue, and any failure leaves the Arabic name (ADR 0038, as for product names).
 */
class CategoryEnglishNameTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE_URL = 'http://chatbot.internal:18001';

    private const ROUTE = self::SERVICE_URL.'/translate/category-name';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.chatbot.url' => self::SERVICE_URL,
            'services.chatbot.api_key' => 'test-shared-secret',
        ]);

        Http::preventStrayRequests();
    }

    public function test_saving_a_category_without_an_english_name_queues_its_translation_and_does_not_wait(): void
    {
        Queue::fake();
        $this->signInPortal($this->createAdmin());

        $id = $this->postJson('/api/admin/categories', ['name' => 'نحاسيات'])
            ->assertCreated()
            ->assertJsonPath('data.category.name_en', null)
            ->json('data.category.id');

        Queue::assertPushed(TranslateCategoryName::class, 1);
        Queue::assertPushed(TranslateCategoryName::class, fn (TranslateCategoryName $job): bool => $job->categoryId === $id);
    }

    public function test_a_category_with_a_staff_english_name_is_not_sent_for_translation(): void
    {
        Queue::fake();
        $this->signInPortal($this->createAdmin());

        $id = $this->postJson('/api/admin/categories', ['name' => 'نحاسيات', 'name_en' => 'Copperware'])
            ->assertCreated()
            ->json('data.category.id');
        $this->putJson('/api/admin/categories/'.$id, ['name' => 'نحاسيات دمشقية', 'name_en' => 'Damascene Copperware'])
            ->assertOk();

        Queue::assertNothingPushed();
    }

    public function test_the_translation_is_kept_with_its_arabic_name_and_reaches_the_customer(): void
    {
        Http::fake([self::ROUTE => Http::response(['name' => 'Copperware'])]);

        $category = $this->arabicCategory('نحاسيات');

        Http::assertSent(fn (Request $request): bool => $request->url() === self::ROUTE
            && $request->hasHeader('X-API-Key', 'test-shared-secret')
            && $request['name'] === 'نحاسيات');
        $stored = DB::table('categories')->where('id', $category->id)->first();
        $this->assertSame('Copperware', $stored->name_en_auto);
        $this->assertSame('نحاسيات', $stored->name_en_auto_source);
        // The translation is not the staff field: the category form stays empty.
        $this->assertNull($stored->name_en);

        $listed = $this->customerCategory($category);
        $this->assertSame('Copperware', $listed['english_name']);
        $this->assertSame('نحاسيات', $listed['name']);
        // The stored translation and its source stay on the server.
        $this->assertArrayNotHasKey('name_en_auto', $listed);
        $this->assertArrayNotHasKey('name_en_auto_source', $listed);
        $this->assertArrayNotHasKey('name_en_auto_failed_source', $listed);

        $this->getJson('/api/customers/categories/'.$category->id.'/products')->assertOk()
            ->assertJsonPath('data.category.english_name', 'Copperware')
            ->assertJsonPath('data.products.0.category.english_name', 'Copperware');
        $this->getJson('/api/customers/search')->assertOk()
            ->assertJsonPath('data.products.0.category.english_name', 'Copperware');
    }

    public function test_the_staff_english_name_comes_before_the_translation(): void
    {
        Http::fake();
        $category = $this->arabicCategory('نحاسيات', ['name_en' => 'Copper Crafts']);
        DB::table('categories')->where('id', $category->id)->update(['name_en_auto' => 'Copperware', 'name_en_auto_source' => 'نحاسيات']);

        $this->assertSame('Copper Crafts', $this->customerCategory($category)['english_name']);
        Http::assertNothingSent();
    }

    /** @return array<string, array{0: \Closure(): mixed}> */
    public static function failedTranslations(): array
    {
        return [
            'the service answers 503' => [fn () => Http::response(['detail' => ['code' => 'provider_unavailable']], 503)],
            'the service is unreachable' => [fn () => throw new ConnectionException('refused')],
            'the answer has no name' => [fn () => Http::response(['name' => ''])],
            'the answer is still Arabic' => [fn () => Http::response(['name' => 'نحاسيات'])],
            'the answer is longer than a name' => [fn () => Http::response(['name' => str_repeat('Copperware ', 10)])],
            'the answer has Eastern digits' => [fn () => Http::response(['name' => 'Copperware ٤٠'])],
            'the answer has two lines' => [fn () => Http::response(['name' => "Copperware\nLovely gifts"])],
            'the service says it is not a name' => [fn () => Http::response(['detail' => ['code' => 'translation_unusable']], 502)],
        ];
    }

    #[DataProvider('failedTranslations')]
    public function test_a_failed_translation_shows_the_arabic_name(\Closure $answer): void
    {
        Http::fake([self::ROUTE => $answer]);

        $category = $this->arabicCategory('نحاسيات');

        $listed = $this->customerCategory($category);
        $this->assertNull($listed['english_name']);
        $this->assertSame('نحاسيات', $listed['name']);
    }

    public function test_an_answer_that_is_not_a_name_is_not_asked_again_until_the_name_changes(): void
    {
        Http::fakeSequence(self::ROUTE)
            ->push(['name' => 'نحاسيات'])
            ->push(['name' => 'Lanterns']);
        $category = $this->arabicCategory('نحاسيات');
        $this->assertSame('نحاسيات', DB::table('categories')->where('id', $category->id)->value('name_en_auto_failed_source'));

        $this->artisan(TranslateCategoryNames::class)->assertSuccessful();
        $category->fresh()->update(['is_active' => true, 'position' => 5]);
        Http::assertSentCount(1);

        $category->fresh()->update(['name' => 'فوانيس']);
        $this->assertSame('Lanterns', $this->customerCategory($category)['english_name']);
    }

    public function test_an_english_name_that_reads_like_the_failure_marker_is_kept(): void
    {
        Http::fake([self::ROUTE => Http::response(['name' => 'unusable'])]);

        $category = $this->arabicCategory('غير قابل للاستعمال');

        $this->assertSame('unusable', $this->customerCategory($category)['english_name']);
        $this->assertNull(DB::table('categories')->where('id', $category->id)->value('name_en_auto_failed_source'));
    }

    public function test_without_the_chatbot_service_or_its_key_customers_see_the_arabic_name(): void
    {
        Queue::fake();
        config(['services.chatbot.url' => '']);
        $withoutUrl = $this->arabicCategory('نحاسيات');

        config(['services.chatbot.url' => self::SERVICE_URL, 'services.chatbot.api_key' => '']);
        $withoutKey = $this->arabicCategory('فوانيس');

        Queue::assertNothingPushed();
        $this->assertNull($this->customerCategory($withoutUrl)['english_name']);
        $this->assertNull($this->customerCategory($withoutKey)['english_name']);
        $this->artisan(TranslateCategoryNames::class)->assertFailed();
    }

    public function test_renaming_the_arabic_name_drops_the_old_translation_and_translates_the_new_name(): void
    {
        Http::fakeSequence(self::ROUTE)
            ->push(['name' => 'Copperware'])
            ->push(['detail' => ['code' => 'provider_unavailable']], 503);
        $category = $this->arabicCategory('نحاسيات');
        $this->assertSame('Copperware', $this->customerCategory($category)['english_name']);
        $this->signInPortal($this->createAdmin());

        $this->putJson('/api/admin/categories/'.$category->id, ['name' => 'فوانيس'])->assertOk();

        Http::assertSentCount(2);
        $this->assertNull(DB::table('categories')->where('id', $category->id)->value('name_en_auto'));
        $this->assertNull($this->customerCategory($category)['english_name']);
    }

    public function test_a_translation_finished_after_a_rename_is_not_kept(): void
    {
        Queue::fake();
        $category = $this->arabicCategory('نحاسيات');
        Http::fake([self::ROUTE => function () use ($category) {
            DB::table('categories')->where('id', $category->id)->update(['name' => 'فوانيس']);

            return Http::response(['name' => 'Copperware']);
        }]);

        (new TranslateCategoryName($category->id))->handle(app(CategoryNameTranslator::class));

        $this->assertNull(DB::table('categories')->where('id', $category->id)->value('name_en_auto'));
        $this->assertNull($this->customerCategory($category)['english_name']);
    }

    public function test_a_translation_is_never_written_over_a_staff_english_name(): void
    {
        Queue::fake();
        $category = $this->arabicCategory('نحاسيات');
        Http::fake([self::ROUTE => function () use ($category) {
            DB::table('categories')->where('id', $category->id)->update(['name_en' => 'Copper Crafts']);

            return Http::response(['name' => 'Copperware']);
        }]);

        (new TranslateCategoryName($category->id))->handle(app(CategoryNameTranslator::class));

        $this->assertNull(DB::table('categories')->where('id', $category->id)->value('name_en_auto'));
        $this->assertSame('Copper Crafts', $this->customerCategory($category)['english_name']);
    }

    public function test_a_translation_kept_for_an_older_name_is_never_shown(): void
    {
        Queue::fake();
        $category = $this->arabicCategory('فوانيس');
        DB::table('categories')->where('id', $category->id)->update(['name_en_auto' => 'Copperware', 'name_en_auto_source' => 'نحاسيات']);

        $this->assertNull($this->customerCategory($category)['english_name']);
    }

    public function test_the_command_queues_every_arabic_name_still_without_an_english_one(): void
    {
        Queue::fake();
        $missing = $this->arabicCategory('نحاسيات');
        $this->arabicCategory('فوانيس', ['name_en' => 'Lanterns']);
        $this->arabicCategory('Mosaic');
        Queue::fake();

        $this->artisan(TranslateCategoryNames::class)->assertSuccessful();

        Queue::assertPushed(TranslateCategoryName::class, 1);
        Queue::assertPushed(TranslateCategoryName::class, fn (TranslateCategoryName $job): bool => $job->categoryId === $missing->id);
    }

    public function test_the_hourly_run_is_scheduled(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->first(fn ($event): bool => str_contains((string) $event->command, 'categories:translate-names'));

        $this->assertNotNull($event);
        $this->assertSame('0 * * * *', $event->expression);
    }

    /**
     * A category with one product a customer can see, so the public list shows it.
     *
     * @param  array<string, mixed>  $attributes
     */
    private function arabicCategory(string $name, array $attributes = []): Category
    {
        $category = Category::query()->create([
            'name' => $name,
            'position' => (int) Category::query()->max('position') + 1,
            ...$attributes,
        ]);
        Product::query()->create([
            'category_id' => $category->id,
            'name' => 'Mosaic Mirror '.$category->id,
            'old_price' => 100,
            'new_price' => 90,
            'amount' => 5,
            'status' => 'active',
        ]);

        return $category;
    }

    /** @return array<string, mixed> */
    private function customerCategory(Category $category): array
    {
        $listed = collect($this->getJson('/api/customers/categories')->assertOk()->json('data.categories'))
            ->firstWhere('id', $category->id);
        $this->assertNotNull($listed);

        return $listed;
    }
}
