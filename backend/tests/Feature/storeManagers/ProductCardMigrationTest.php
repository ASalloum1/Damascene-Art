<?php

namespace Tests\Feature\storeManagers;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class ProductCardMigrationTest extends TestCase
{
    public function test_shared_card_migration_preserves_legacy_products_and_allows_uncategorized_cards(): void
    {
        $connectionName = 'product_card_legacy_probe';
        $previousConnection = DB::getDefaultConnection();
        $sqliteConfig = config('database.connections.sqlite');
        $sqliteConfig['database'] = ':memory:';

        config(["database.connections.{$connectionName}" => $sqliteConfig]);
        DB::purge($connectionName);
        DB::setDefaultConnection($connectionName);

        try {
            Schema::create('categories', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('store_id');
                $table->string('name');
                $table->timestamps();
            });
            Schema::create('products', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('category_id')->constrained()->cascadeOnDelete();
                $table->string('name');
                $table->decimal('old_price', 10, 2)->nullable();
                $table->decimal('new_price', 10, 2)->nullable();
                $table->integer('amount')->default(0);
                $table->string('image')->nullable();
                $table->string('status')->nullable();
                $table->decimal('average_rate', 4, 2)->nullable();
                $table->timestamps();
            });

            DB::table('categories')->insert([
                'id' => 7,
                'store_id' => 3,
                'name' => 'Legacy category',
                'created_at' => '2026-10-01 12:00:00',
                'updated_at' => '2026-10-02 12:00:00',
            ]);
            DB::table('products')->insert([
                'id' => 11,
                'category_id' => 7,
                'name' => 'Legacy bowl',
                'old_price' => 150,
                'new_price' => 120,
                'amount' => 12,
                'image' => 'legacy-bowl.jpg',
                'status' => 'active',
                'average_rate' => 4.7,
                'created_at' => '2026-10-03 12:00:00',
                'updated_at' => '2026-10-04 12:00:00',
            ]);

            $migration = require database_path(
                'migrations/2026_11_14_000002_add_shared_product_details_and_optional_category.php'
            );
            $migration->up();

            $legacy = DB::table('products')->where('id', 11)->first();
            $this->assertSame(7, (int) $legacy->category_id);
            $this->assertSame('Legacy bowl', $legacy->name);
            $this->assertSame(12, (int) $legacy->amount);
            $this->assertSame('legacy-bowl.jpg', $legacy->image);
            $this->assertNull($legacy->details);
            $this->assertSame(1, DB::table('categories')->where('id', 7)->count());

            DB::table('products')->insert([
                'id' => 12,
                'category_id' => null,
                'name' => 'Shared warehouse card',
                'details' => 'Hammered brass, 28 cm diameter',
                'old_price' => 210,
                'new_price' => 210,
                'amount' => 0,
                'image' => 'warehouse-tray.jpg',
                'status' => 'active',
                'average_rate' => 0,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $this->assertDatabaseHas('products', [
                'id' => 12,
                'category_id' => null,
                'details' => 'Hammered brass, 28 cm diameter',
                'amount' => 0,
            ]);
        } finally {
            DB::setDefaultConnection($previousConnection);
            DB::purge($connectionName);
        }
    }
}
