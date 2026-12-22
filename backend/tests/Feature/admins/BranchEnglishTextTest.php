<?php

namespace Tests\Feature\admins;

use App\Console\Commands\TranslateBranchTexts;
use App\Jobs\TranslateBranchText;
use App\Models\Store;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class BranchEnglishTextTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE = 'http://chatbot.internal:18001';

    private const ROUTE = self::SERVICE.'/translate/branch-text';

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.chatbot.url' => self::SERVICE,
            'services.chatbot.api_key' => 'test-shared-key',
            'queue.default' => 'database',
        ]);
        Http::preventStrayRequests();
    }

    public function test_a_save_queues_each_missing_translation_only_after_commit_and_never_waits(): void
    {
        Http::fake();
        [, , $branch] = $this->createStoreManagerWithStore();
        $this->signInPortal($this->createAdmin());

        DB::transaction(function () use ($branch) {
            $this->putJson('/api/admin/stores/'.$branch->id, [
                'name' => 'السوق', 'address' => 'دمشق', 'description' => 'حرف يدوية',
                'visit' => ['name_en' => 'Souq'],
            ])->assertOk();
            $this->assertSame(0, Queue::size());
        });

        $this->assertSame(2, Queue::size());
        Http::assertNothingSent();
    }

    public function test_only_physical_branches_with_arabic_letters_and_both_settings_queue_work(): void
    {
        Store::create(['name' => 'Main', 'address' => 'Damascus ١٢', 'description' => 'Old Town']);
        Store::whereNotNull('system_key')->get()->each->update(['description' => 'حرف']);
        $this->assertSame(0, Queue::size());

        config(['services.chatbot.url' => ' ']);
        Store::create(['name' => 'السوق']);
        config(['services.chatbot.url' => self::SERVICE, 'services.chatbot.api_key' => '']);
        Store::create(['name' => 'الساحل']);
        $this->assertSame(0, Queue::size());

        config(['services.chatbot.api_key' => 'test-shared-key']);
        Store::create(['name' => 'السوق القديم']);
        $this->assertSame(1, Queue::size());
    }

    public function test_one_branch_can_show_a_written_name_a_translated_address_and_an_untranslated_description(): void
    {
        Http::fake([self::ROUTE => fn (Request $request) => match ($request['field']) {
            'address' => Http::response(['text' => 'Old Damascus']),
            'description' => Http::response([], 503),
        }]);

        [, , $branch] = $this->createStoreManagerWithStore();
        $this->signInPortal($this->createAdmin());
        $this->putJson('/api/admin/stores/'.$branch->id, [
            'name' => 'السوق', 'address' => 'دمشق القديمة', 'description' => 'حرف يدوية',
            'visit' => ['name_en' => 'Souq', 'lat' => 33.5, 'lng' => 36.3],
        ])->assertOk();
        $this->runTranslations();

        Http::assertSentCount(2);
        Http::assertSent(fn (Request $request) => $request->hasHeader('X-API-Key', 'test-shared-key')
            && $request->data() === ['field' => 'address', 'text' => 'دمشق القديمة']);
        $this->assertDatabaseHas('stores', [
            'id' => $branch->id, 'address_en_auto' => 'Old Damascus', 'address_en_auto_source' => 'دمشق القديمة',
            'description_en_auto' => null, 'description_en_auto_source' => null,
        ]);

        $this->getJson('/api/customers/branches')->assertOk()
            ->assertJsonPath('branches.0.english_name', 'Souq')
            ->assertJsonPath('branches.0.english_address', 'Old Damascus')
            ->assertJsonPath('branches.0.english_description', '')
            ->assertJsonPath('branches.0.description', 'حرف يدوية')
            ->assertJsonMissingPath('branches.0.address_en_auto')
            ->assertJsonMissingPath('branches.0.address_en_auto_source');
        $this->getJson('/api/admin/stores/'.$branch->id)->assertOk()
            ->assertJsonPath('data.store.visit.name_en', 'Souq')
            ->assertJsonPath('data.store.visit.address_en', null)
            ->assertJsonPath('data.store.visit.description_en', null);
    }

    public function test_a_late_translation_is_discarded_after_an_arabic_or_manual_english_edit(): void
    {
        $branch = Store::create(['name' => 'السوق', 'address' => 'دمشق', 'status' => 'active', 'lat' => 1, 'lng' => 2]);
        Http::fake([self::ROUTE => function (Request $request) use ($branch) {
            $name = $request['field'] === 'name';
            DB::table('stores')->where('id', $branch->id)->update(
                $name ? ['name' => 'الساحل'] : ['address_en' => 'Damascus City']
            );

            return Http::response(['text' => $name ? 'Souq' : 'Damascus']);
        }]);

        $this->runTranslations();

        Http::assertSentCount(2);
        $this->assertDatabaseHas('stores', [
            'id' => $branch->id, 'name_en_auto' => null, 'name_en_auto_source' => null,
            'address_en_auto' => null, 'address_en_auto_source' => null,
        ]);
        $this->getJson('/api/customers/branches')->assertOk()
            ->assertJsonPath('branches.0.english_name', '')
            ->assertJsonPath('branches.0.english_address', 'Damascus City');
    }

    public function test_changing_arabic_invalidates_only_that_field_and_queues_the_new_text(): void
    {
        Http::fake([self::ROUTE => fn (Request $request) => Http::response(['text' => match ($request['text']) {
            'السوق' => 'Souq',
            'الساحل' => 'Coast',
            'حرف من دمشق' => "Crafts\nfrom Damascus",
        }])]);
        $branch = Store::create(['name' => 'السوق', 'description' => 'حرف من دمشق', 'status' => 'active', 'lat' => 1, 'lng' => 2]);
        $this->runTranslations();
        $this->getJson('/api/customers/branches')->assertOk()->assertJsonPath('branches.0.english_name', 'Souq');

        $branch->refresh()->update(['name' => 'الساحل']);
        $this->assertDatabaseHas('stores', ['id' => $branch->id, 'name_en_auto' => null, 'name_en_auto_source' => null]);
        $this->getJson('/api/customers/branches')->assertOk()
            ->assertJsonPath('branches.0.english_name', '')
            ->assertJsonPath('branches.0.english_description', "Crafts\nfrom Damascus");

        $this->runTranslations();
        Http::assertSentCount(3);
        $this->getJson('/api/customers/branches')->assertOk()->assertJsonPath('branches.0.english_name', 'Coast');
    }

    public function test_the_directory_checks_the_source_even_when_a_stale_translation_is_still_stored(): void
    {
        $branch = Store::create(['name' => 'السوق', 'address' => 'دمشق', 'status' => 'active', 'lat' => 1, 'lng' => 2]);
        DB::table('stores')->where('id', $branch->id)->update([
            'name_en' => 'The Market', 'name_en_auto' => 'Souq', 'name_en_auto_source' => 'السوق',
            'address_en_auto' => 'Latakia', 'address_en_auto_source' => 'اللاذقية',
        ]);

        $this->getJson('/api/customers/branches')->assertOk()
            ->assertJsonPath('branches.0.english_name', 'The Market')
            ->assertJsonPath('branches.0.english_address', '');
    }

    public function test_a_broken_connection_or_malformed_success_keeps_neither_text_nor_source(): void
    {
        $attempts = [];
        Http::fake([self::ROUTE => function (Request $request) use (&$attempts) {
            $attempts[] = $request['field'];

            return match ($request['field']) {
                'name' => throw new ConnectionException('refused'),
                'address' => Http::response(['text' => "Damascus\nدمشق"]),
                'description' => Http::response(['text' => '']),
            };
        }]);
        $branch = Store::create(['name' => 'السوق', 'address' => 'دمشق', 'description' => 'حرف']);
        $this->runTranslations();
        $this->assertEqualsCanonicalizing(['name', 'address', 'description'], $attempts);
        $this->assertDatabaseHas('stores', [
            'id' => $branch->id, 'name_en_auto' => null, 'name_en_auto_source' => null,
            'address_en_auto' => null, 'address_en_auto_source' => null,
            'description_en_auto' => null, 'description_en_auto_source' => null,
        ]);
    }

    public function test_an_unusable_answer_is_not_asked_again_until_its_arabic_text_changes(): void
    {
        Http::fake([self::ROUTE => fn (Request $request) => match ($request['field']) {
            'name' => Http::response(['detail' => ['code' => 'translation_unusable']], 502),
            'address' => Http::response(['text' => "Damascus\nدمشق"]),
            'description' => Http::response(['detail' => ['code' => 'provider_unavailable']], 503),
        }]);
        $branch = Store::create(['name' => 'السوق', 'address' => 'دمشق', 'description' => 'حرف']);
        $this->runTranslations();
        Http::assertSentCount(3);

        // A refusal or a malformed answer is remembered; an unavailable service is asked again.
        $branch->refresh();
        $this->assertFalse($branch->needsTranslation('name'));
        $this->assertFalse($branch->needsTranslation('address'));
        $this->assertTrue($branch->needsTranslation('description'));
        foreach (['name', 'address', 'description'] as $field) {
            TranslateBranchText::dispatch($branch->id, $field);
        }
        $this->runTranslations();
        Http::assertSentCount(4);
        $this->assertSame('description', Http::recorded()->last()[0]['field']);

        $branch->update(['name' => 'الساحل']);
        $this->assertTrue($branch->refresh()->needsTranslation('name'));
        $this->assertFalse($branch->needsTranslation('address'));
    }

    public function test_text_longer_than_the_service_accepts_stays_arabic_without_a_model_call(): void
    {
        Store::create(['name' => 'السوق', 'address' => str_repeat('ن', 2001), 'description' => str_repeat('ن', 2000)]);

        $this->assertSame(2, Queue::size());
        $this->assertEqualsCanonicalizing(['name', 'description'], array_map(
            fn (string $payload): string => unserialize(json_decode($payload, true)['data']['command'])->field,
            DB::table('jobs')->pluck('payload')->all(),
        ));
    }

    public function test_even_with_a_synchronous_default_the_save_leaves_the_model_call_to_a_worker(): void
    {
        config(['queue.default' => 'sync']);
        Http::fake([self::ROUTE => Http::response(['text' => 'Souq'])]);

        Store::create(['name' => 'السوق']);

        Http::assertNothingSent();
        $this->assertSame(1, Queue::connection('database')->size());
    }

    public function test_an_unrelated_save_queues_nothing_and_the_hourly_command_retries_a_failed_service(): void
    {
        Http::fake([self::ROUTE => fn (Request $request) => $request['field'] === 'name'
            ? Http::response(['text' => 'Souq'])
            : Http::response([], 503)]);
        [, , $branch] = $this->createStoreManagerWithStore();
        $branch->update(['name' => 'السوق', 'address' => 'دمشق']);
        $this->runTranslations();
        Http::assertSentCount(2);

        // ADR 0038: only a new branch or a changed text, Arabic or English, queues from a save.
        $branch->refresh()->update(['lat' => 33.5, 'lng' => 36.3]);
        $this->signInPortal($this->createAdmin());
        $this->postJson('/api/admin/stores/'.$branch->id.'/status', ['status' => 'disabled'])->assertOk();
        $this->assertSame(0, Queue::size());

        $this->artisan(TranslateBranchTexts::class)->assertSuccessful();
        $this->assertSame(1, Queue::size());
        $this->runTranslations();
        Http::assertSentCount(3);
        $this->assertSame('address', Http::recorded()->last()[0]['field']);
    }

    public function test_clearing_the_written_english_queues_a_translation_of_the_arabic(): void
    {
        $branch = Store::create(['name' => 'السوق', 'name_en' => 'The Souq']);
        $this->assertSame(0, Queue::size());

        $branch->update(['name_en' => null]);

        $this->assertSame(1, Queue::size());
    }

    public function test_the_command_queues_every_existing_branch_text_still_without_english(): void
    {
        Http::fake([self::ROUTE => Http::response(['text' => 'Souq'])]);
        $branch = Store::withoutEvents(fn () => Store::create([
            'name' => 'السوق', 'address' => 'دمشق', 'description' => 'حرف', 'address_en' => 'Damascus',
        ]));
        DB::table('stores')->where('id', $branch->id)->update(['description_en_auto_failed_source' => 'حرف']);
        Store::withoutEvents(fn () => Store::create(['name' => 'Coast Branch', 'address' => 'Latakia']));
        Store::query()->whereNotNull('system_key')->update(['description' => 'حرف']);
        $this->assertSame(0, Queue::size());

        $this->artisan(TranslateBranchTexts::class)->expectsOutput('Queued 1 branch text translations.')->assertSuccessful();
        $this->artisan(TranslateBranchTexts::class)->assertSuccessful();

        // A job already waiting for the same text is not queued twice.
        $this->assertSame(1, Queue::size());
        $this->runTranslations();
        Http::assertSent(fn (Request $request) => $request->data() === ['field' => 'name', 'text' => 'السوق']);
        Http::assertSentCount(1);
        $this->assertSame($branch->id, Store::where('name', 'السوق')->value('id'));
    }

    public function test_the_command_refuses_to_run_without_the_chatbot_service(): void
    {
        config(['services.chatbot.api_key' => '']);

        $this->artisan(TranslateBranchTexts::class)->assertFailed();
    }

    public function test_the_hourly_run_is_scheduled(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->first(fn ($event): bool => str_contains((string) $event->command, 'branches:translate-texts'));

        $this->assertNotNull($event);
        $this->assertSame('0 * * * *', $event->expression);
    }

    private function runTranslations(): void
    {
        while ($job = Queue::pop()) {
            $job->fire();
        }
    }
}
