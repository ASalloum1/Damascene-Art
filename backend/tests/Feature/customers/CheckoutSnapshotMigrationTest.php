<?php

namespace Tests\Feature\customers;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class CheckoutSnapshotMigrationTest extends TestCase
{
    public function test_snapshot_and_allocation_migration_preserves_legacy_cart_shipping_and_source_rows(): void
    {
        $connectionName = 'checkout_snapshot_legacy_probe';
        $previousConnection = DB::getDefaultConnection();
        $sqliteConfig = config('database.connections.sqlite');
        $sqliteConfig['database'] = ':memory:';
        config(["database.connections.{$connectionName}" => $sqliteConfig]);
        DB::purge($connectionName);
        DB::setDefaultConnection($connectionName);

        try {
            Schema::create('stores', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->timestamps();
            });
            Schema::create('product_carts', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('cart_id');
                $table->unsignedBigInteger('product_id');
                $table->unsignedInteger('count');
                $table->decimal('sum_price', 12, 2);
                $table->timestamps();
            });
            Schema::create('shippings', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('cart_id');
                $table->string('country')->nullable();
                $table->string('city')->nullable();
                $table->string('shipping_type');
                $table->string('wrapping_type')->nullable();
                $table->timestamps();
            });
            Schema::create('online_source_preferences', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('store_id');
                $table->boolean('enabled')->default(false);
                $table->timestamps();
            });

            DB::table('stores')->insert(['id' => 4, 'name' => 'Legacy branch', 'created_at' => now(), 'updated_at' => now()]);
            DB::table('product_carts')->insert([
                'id' => 12,
                'cart_id' => 9,
                'product_id' => 6,
                'count' => 3,
                'sum_price' => 240,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('shippings')->insert([
                'id' => 8,
                'cart_id' => 9,
                'country' => 'Syria',
                'city' => 'Damascus',
                'shipping_type' => 'standard',
                'wrapping_type' => 'standard',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('online_source_preferences')->insert([
                'id' => 3,
                'store_id' => 4,
                'enabled' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $migration = require database_path('migrations/2026_11_14_000001_add_order_item_allocations_and_purchase_snapshots.php');
            $migration->up();

            $this->assertSame(1, DB::table('product_carts')->count());
            $this->assertSame(12, (int) DB::table('product_carts')->value('id'));
            $this->assertSame(3, (int) DB::table('product_carts')->value('count'));
            $this->assertNull(DB::table('product_carts')->value('product_snapshot'));
            $this->assertSame(1, DB::table('shippings')->count());
            $this->assertSame('Damascus', DB::table('shippings')->value('city'));
            $this->assertNull(DB::table('shippings')->value('shipping_fee'));
            $this->assertSame(1, DB::table('online_source_preferences')->count());
            $this->assertTrue((bool) DB::table('online_source_preferences')->value('enabled'));
            $this->assertNull(DB::table('online_source_preferences')->value('sort_order'));
            $this->assertSame(0, DB::table('order_item_allocations')->count());
        } finally {
            DB::setDefaultConnection($previousConnection);
            DB::purge($connectionName);
        }
    }
}
