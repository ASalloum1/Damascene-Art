<?php

namespace Tests\Feature\admins;

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * The products table is rebuilt on SQLite to change its category key. Like `php artisan migrate`
 * on SQLite, this runs outside a transaction, so rows that hang off products survive the rebuild.
 */
class CategoryKeyMigrationTest extends TestCase
{
    public function test_the_rebuild_keeps_every_product_and_the_rows_that_reference_it(): void
    {
        $connectionName = 'category_key_probe';
        $previousConnection = DB::getDefaultConnection();
        $sqliteConfig = config('database.connections.sqlite');
        $sqliteConfig['database'] = ':memory:';
        config(["database.connections.{$connectionName}" => $sqliteConfig]);
        DB::purge($connectionName);
        DB::setDefaultConnection($connectionName);

        try {
            Artisan::call('migrate', ['--database' => $connectionName, '--force' => true]);
            $now = now();
            DB::table('categories')->insert(['id' => 7, 'name' => 'زجاجيات', 'created_at' => $now, 'updated_at' => $now]);
            DB::table('products')->insert([
                'id' => 11, 'category_id' => 7, 'name' => 'فانوس زجاجي', 'amount' => 3,
                'created_at' => $now, 'updated_at' => $now,
            ]);
            DB::table('product_images')->insert([
                'product_id' => 11, 'image_path' => 'products/lantern.jpg', 'created_at' => $now, 'updated_at' => $now,
            ]);
            /** @var Migration $migration */
            $migration = require database_path('migrations/2026_12_18_000001_keep_products_when_their_category_is_deleted.php');

            $migration->down();
            $this->assertSame('CASCADE', $this->categoryKeyOnDelete());
            $migration->up();

            $this->assertSame('SET NULL', $this->categoryKeyOnDelete());
            $this->assertSame(7, (int) DB::table('products')->where('id', 11)->value('category_id'));
            $this->assertSame(1, DB::table('product_images')->where('product_id', 11)->count());
            $this->assertSame([], DB::select('PRAGMA foreign_key_check'));
            $this->assertSame(1, (int) DB::scalar('PRAGMA foreign_keys'));

            DB::table('categories')->where('id', 7)->delete();
            $this->assertNull(DB::table('products')->where('id', 11)->value('category_id'));
        } finally {
            DB::setDefaultConnection($previousConnection);
            DB::purge($connectionName);
        }
    }

    private function categoryKeyOnDelete(): string
    {
        $keys = collect(DB::select('PRAGMA foreign_key_list(products)'))->where('from', 'category_id')->values();
        $this->assertCount(1, $keys);

        return $keys[0]->on_delete;
    }
}
