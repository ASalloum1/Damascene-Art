<?php

namespace Tests\Feature\admins;

use App\Jobs\TranslateBranchText;
use App\Models\Store;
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

    public function test_a_later_save_retries_a_missing_translation_without_repeating_a_successful_one(): void
    {
        Http::fake([self::ROUTE => fn (Request $request) => $request['field'] === 'name'
            ? Http::response(['text' => 'Souq'])
            : Http::response([], 503)]);
        $branch = Store::create(['name' => 'السوق', 'address' => 'دمشق']);
        $this->runTranslations();

        $branch->refresh()->update(['lat' => 33.5, 'lng' => 36.3]);
        $this->assertSame(1, Queue::size());
        $this->runTranslations();
        Http::assertSentCount(3);
        $this->assertSame('address', Http::recorded()->last()[0]['field']);
    }

    private function runTranslations(): void
    {
        while ($job = Queue::pop()) {
            $job->fire();
        }
    }
}
