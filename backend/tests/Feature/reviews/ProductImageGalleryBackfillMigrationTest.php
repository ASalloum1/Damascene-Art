<?php

namespace Tests\Feature\reviews;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ProductImageGalleryBackfillMigrationTest extends TestCase
{
    private string $previousConnection;

    protected function setUp(): void
    {
        parent::setUp();

        $this->previousConnection = DB::getDefaultConnection();
        config(['database.connections.product_gallery_legacy' => [
            'driver' => 'sqlite',
            'database' => ':memory:',
            'prefix' => '',
            'foreign_key_constraints' => true,
        ]]);
        DB::purge('product_gallery_legacy');
        DB::setDefaultConnection('product_gallery_legacy');

        Schema::create('users', fn (Blueprint $table) => $table->id());
        Schema::create('products', function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('image')->nullable();
            $table->timestamps();
        });
        Schema::create('product_requests', fn (Blueprint $table) => $table->id());

        DB::table('users')->insert(['id' => 5]);
        DB::table('products')->insert([
            ['id' => 11, 'name' => 'Mosaic lamp', 'image' => '/storage/marketing.png'],
            ['id' => 12, 'name' => 'Copper tray', 'image' => 'https://cdn.example.test/tray.png?signature=keep'],
            ['id' => 13, 'name' => 'Empty fixture', 'image' => null],
            ['id' => 14, 'name' => 'Historical overflow', 'image' => null],
        ]);
        DB::table('product_requests')->insert(['id' => 19]);

        $galleryMigration = require database_path('migrations/2026_11_16_000001_create_marketing_scene_gallery_tables.php');
        $galleryMigration->up();

        $draftId = '1b7bf868-0a82-4ab2-8ad4-5d1242fc1660';
        DB::table('marketing_scene_drafts')->insert([
            'id' => $draftId,
            'user_id' => 5,
            'product_id' => 11,
            'theme_id' => 'damascus',
            'image_path' => 'scenes/marketing-drafts/draft.png',
            'status' => 'approved',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('product_images')->insert([
            [
                'id' => 21,
                'product_id' => 11,
                'image_path' => 'marketing.png',
                'source_product_request_id' => 19,
                'source_marketing_scene_draft_id' => $draftId,
                'created_by_user_id' => 5,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => 22,
                'product_id' => 11,
                'image_path' => 'side.png',
                'source_product_request_id' => null,
                'source_marketing_scene_draft_id' => null,
                'created_by_user_id' => null,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);
        for ($index = 0; $index < 6; $index++) {
            DB::table('product_images')->insert([
                'product_id' => 14,
                'image_path' => "legacy-{$index}.png",
                'source_product_request_id' => null,
                'source_marketing_scene_draft_id' => null,
                'created_by_user_id' => null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    protected function tearDown(): void
    {
        DB::setDefaultConnection($this->previousConnection);
        DB::purge('product_gallery_legacy');

        parent::tearDown();
    }

    public function test_backfill_preserves_scene_rows_reuses_legacy_urls_and_reports_historical_exceptions(): void
    {
        $metadataMigration = require database_path('migrations/2026_12_02_000001_add_gallery_metadata_to_product_images.php');
        $metadataMigration->up();
        $outboxMigration = require database_path('migrations/2026_12_02_000002_create_product_image_visual_search_outbox.php');
        $outboxMigration->up();

        $this->assertDatabaseHas('product_images', [
            'id' => 21,
            'product_id' => 11,
            'image_path' => 'marketing.png',
            'source_product_request_id' => 19,
            'source_marketing_scene_draft_id' => '1b7bf868-0a82-4ab2-8ad4-5d1242fc1660',
            'created_by_user_id' => 5,
            'source' => 'marketing_scene',
            'is_primary' => true,
            'sort_order' => 0,
        ]);
        $this->assertDatabaseHas('product_images', [
            'id' => 22,
            'source' => 'marketing_scene',
            'is_primary' => false,
            'sort_order' => 1,
        ]);
        $this->assertSame(2, DB::table('product_images')->where('product_id', 11)->count());
        $this->assertSame(
            Storage::disk('public')->url('marketing.png'),
            DB::table('products')->where('id', 11)->value('image'),
        );

        $external = DB::table('product_images')->where('product_id', 12)->first();
        $this->assertSame('https://cdn.example.test/tray.png?signature=keep', $external->image_path);
        $this->assertSame('uploaded', $external->source);
        $this->assertSame(1, $external->is_primary);
        $this->assertSame(
            'https://cdn.example.test/tray.png?signature=keep',
            DB::table('products')->where('id', 12)->value('image'),
        );

        $this->assertSame(6, DB::table('product_images')->where('product_id', 14)->count());
        $this->assertSame(1, DB::table('product_images')->where('product_id', 14)->where('is_primary', true)->count());
        $this->assertSame(0, DB::table('product_images')->where('product_id', 13)->count());
        $this->assertSame(9, DB::table('product_image_visual_search_outbox')->count());
    }
}
