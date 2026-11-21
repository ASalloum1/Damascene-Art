<?php

namespace Tests\Feature\onlineManagers;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class LocationStockMigrationTest extends TestCase
{
    public function test_location_schema_upgrade_preserves_legacy_records_without_backfilling_stock(): void
    {
        $originalConnection = config('database.default');
        $probeConnection = config("database.connections.{$originalConnection}");
        $probeConnection['database'] = ':memory:';
        config(['database.connections.location_stock_legacy_probe' => $probeConnection]);
        DB::purge('location_stock_legacy_probe');
        DB::setDefaultConnection('location_stock_legacy_probe');

        try {
            Schema::create('stores', function ($table): void {
                $table->id();
                $table->unsignedBigInteger('store_manager_id');
                $table->string('name');
                $table->string('status')->default('active');
                $table->timestamps();
            });
            Schema::create('products', function ($table): void {
                $table->id();
                $table->unsignedBigInteger('amount')->default(0);
                $table->timestamps();
            });
            Schema::create('carts', function ($table): void {
                $table->id();
                $table->string('status')->nullable();
                $table->decimal('total_price_before_coupon')->default(0);
                $table->timestamps();
            });

            DB::table('stores')->insert([
                'id' => 7,
                'store_manager_id' => 3,
                'name' => 'Legacy Damascus Branch',
                'status' => 'active',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('products')->insert([
                'id' => 11,
                'amount' => 12,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('carts')->insert([
                'id' => 19,
                'status' => 'completed',
                'total_price_before_coupon' => 240,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $migration = require database_path('migrations/2026_11_13_100001_enable_location_stock_and_online_manager.php');
            $migration->up();

            $this->assertSame('Legacy Damascus Branch', DB::table('stores')->where('id', 7)->value('name'));
            $this->assertSame(3, (int) DB::table('stores')->where('id', 7)->value('store_manager_id'));
            $this->assertSame(12, (int) DB::table('products')->where('id', 11)->value('amount'));
            $this->assertSame('completed', DB::table('carts')->where('id', 19)->value('status'));
            $this->assertSame(0, DB::table('store_stock_balances')->count());
            $this->assertSame(0, DB::table('online_warehouse_allowances')->count());
        } finally {
            DB::disconnect('location_stock_legacy_probe');
            DB::purge('location_stock_legacy_probe');
            DB::setDefaultConnection($originalConnection);
            config(['database.default' => $originalConnection]);
        }
    }
}
