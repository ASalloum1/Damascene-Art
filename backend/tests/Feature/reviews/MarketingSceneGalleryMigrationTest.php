<?php

namespace Tests\Feature\reviews;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class MarketingSceneGalleryMigrationTest extends TestCase
{
    private string $previousConnection;

    protected function setUp(): void
    {
        parent::setUp();

        $this->previousConnection = DB::getDefaultConnection();
        config(['database.connections.marketing_scene_legacy' => [
            'driver' => 'sqlite',
            'database' => ':memory:',
            'prefix' => '',
            'foreign_key_constraints' => true,
        ]]);
        DB::purge('marketing_scene_legacy');
        DB::setDefaultConnection('marketing_scene_legacy');

        Schema::create('users', fn (Blueprint $table) => $table->id());
        Schema::create('products', function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('image')->nullable();
        });
        Schema::create('product_requests', fn (Blueprint $table) => $table->id());
        DB::table('users')->insert(['id' => 5]);
        DB::table('products')->insert(['id' => 11, 'name' => 'Legacy mosaic', 'image' => '/storage/legacy.png']);
        DB::table('product_requests')->insert(['id' => 19]);
    }

    protected function tearDown(): void
    {
        DB::setDefaultConnection($this->previousConnection);
        DB::purge('marketing_scene_legacy');

        parent::tearDown();
    }

    public function test_gallery_migration_preserves_legacy_products_and_requests(): void
    {
        $migration = require database_path('migrations/2026_11_16_000001_create_marketing_scene_gallery_tables.php');
        $migration->up();

        $this->assertSame('Legacy mosaic', DB::table('products')->where('id', 11)->value('name'));
        $this->assertSame('/storage/legacy.png', DB::table('products')->where('id', 11)->value('image'));
        $this->assertSame(19, DB::table('product_requests')->where('id', 19)->value('id'));
        $this->assertSame(0, DB::table('product_images')->count());
    }
}
