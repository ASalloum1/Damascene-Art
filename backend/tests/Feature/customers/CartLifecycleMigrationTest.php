<?php

namespace Tests\Feature\customers;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class CartLifecycleMigrationTest extends TestCase
{
    public function test_migration_preserves_legacy_carts_and_backfills_the_expiry_activity(): void
    {
        $connectionName = 'cart_lifecycle_migration_test';
        $previousConnection = DB::getDefaultConnection();
        $sqliteConfig = config('database.connections.sqlite');
        $sqliteConfig['database'] = ':memory:';

        config(["database.connections.{$connectionName}" => $sqliteConfig]);
        DB::purge($connectionName);
        DB::setDefaultConnection($connectionName);

        try {
            Schema::create('carts', function (Blueprint $table): void {
                $table->id();
                $table->string('status');
                $table->timestamps();
            });

            DB::table('carts')->insert([
                'status' => 'in-progres',
                'created_at' => '2026-11-01 10:00:00',
                'updated_at' => '2026-11-03 14:00:00',
            ]);

            $migration = require database_path(
                'migrations/2026_11_13_000001_add_cart_item_activity_and_pricing_revision_to_carts_table.php'
            );
            $migration->up();

            $cart = DB::table('carts')->first();

            $this->assertSame('in-progres', $cart->status);
            $this->assertSame('2026-11-03 14:00:00', $cart->last_items_changed_at);
            $this->assertSame(0, (int) $cart->pricing_revision);
            $this->assertSame(1, DB::table('carts')->count());
        } finally {
            DB::setDefaultConnection($previousConnection);
            DB::purge($connectionName);
        }
    }
}
