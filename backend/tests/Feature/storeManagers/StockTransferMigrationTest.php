<?php

namespace Tests\Feature\storeManagers;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class StockTransferMigrationTest extends TestCase
{
    public function test_transfer_migration_preserves_existing_location_stock_rows(): void
    {
        $connectionName = 'stock_transfer_legacy_probe';
        $previousConnection = DB::getDefaultConnection();
        $databasePath = tempnam(sys_get_temp_dir(), 'stock-transfer-migration-');
        $sqliteConfig = config('database.connections.sqlite');
        $sqliteConfig['database'] = $databasePath;
        config(["database.connections.{$connectionName}" => $sqliteConfig]);
        DB::purge($connectionName);
        DB::setDefaultConnection($connectionName);

        try {
            Schema::create('stores', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->timestamps();
            });
            Schema::create('products', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->timestamps();
            });
            Schema::create('users', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->timestamps();
            });
            Schema::create('store_stock_balances', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('product_id');
                $table->unsignedBigInteger('store_id');
                $table->unsignedInteger('quantity')->default(0);
                $table->timestamps();
                $table->unique(['product_id', 'store_id']);
            });

            DB::table('stores')->insert(['id' => 4, 'name' => 'Legacy branch', 'created_at' => now(), 'updated_at' => now()]);
            DB::table('products')->insert(['id' => 6, 'name' => 'Legacy tray', 'created_at' => now(), 'updated_at' => now()]);
            DB::table('users')->insert(['id' => 2, 'name' => 'Legacy manager', 'created_at' => now(), 'updated_at' => now()]);
            DB::table('store_stock_balances')->insert([
                'id' => 19,
                'product_id' => 6,
                'store_id' => 4,
                'quantity' => 12,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $migration = require database_path('migrations/2026_11_14_000001_create_stock_transfers_and_add_reserved_quantity.php');
            $migration->up();

            $balance = DB::table('store_stock_balances')->first();
            $this->assertSame(1, DB::table('store_stock_balances')->count());
            $this->assertSame(19, (int) $balance->id);
            $this->assertSame(6, (int) $balance->product_id);
            $this->assertSame(4, (int) $balance->store_id);
            $this->assertSame(12, (int) $balance->quantity);
            $this->assertSame(0, (int) $balance->reserved_quantity);
            $this->assertSame(0, DB::table('stock_transfers')->count());
            $this->assertSame(0, DB::table('stock_transfer_events')->count());
        } finally {
            DB::setDefaultConnection($previousConnection);
            DB::purge($connectionName);
            @unlink($databasePath);
            @unlink($databasePath.'-journal');
            @unlink($databasePath.'-wal');
            @unlink($databasePath.'-shm');
        }
    }
}
