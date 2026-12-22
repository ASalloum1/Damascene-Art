<?php

namespace Tests\Feature\System;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class CustomerReturnMigrationTest extends TestCase
{
    public function test_return_and_damage_migration_preserves_existing_order_stock_and_treasury_rows(): void
    {
        $connectionName = 'customer_return_legacy_probe';
        $previousConnection = DB::getDefaultConnection();
        $databasePath = tempnam(sys_get_temp_dir(), 'customer-return-migration-');
        $sqliteConfig = config('database.connections.sqlite');
        $sqliteConfig['database'] = $databasePath;
        config(["database.connections.{$connectionName}" => $sqliteConfig]);
        DB::purge($connectionName);
        DB::setDefaultConnection($connectionName);

        try {
            Schema::create('users', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->timestamps();
            });
            Schema::create('stores', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->timestamps();
            });
            Schema::create('customers', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('user_id');
                $table->timestamps();
            });
            Schema::create('products', function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->decimal('new_price', 10, 2)->nullable();
                $table->decimal('old_price', 10, 2)->nullable();
                $table->timestamps();
            });
            Schema::create('carts', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('customer_id');
                $table->string('status');
                $table->string('order_number');
                $table->timestamps();
            });
            Schema::create('product_carts', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('cart_id');
                $table->unsignedBigInteger('product_id')->nullable();
                $table->unsignedInteger('count');
                $table->decimal('sum_price', 14, 2);
                $table->json('product_snapshot')->nullable();
                $table->timestamps();
            });
            Schema::create('shippings', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('cart_id');
                $table->decimal('shipping_fee', 14, 2)->nullable();
                $table->timestamps();
            });
            Schema::create('store_stock_balances', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('product_id');
                $table->unsignedBigInteger('store_id');
                $table->unsignedInteger('quantity');
                $table->unsignedInteger('reserved_quantity')->default(0);
                $table->timestamps();
            });
            Schema::create('treasury_movements', function (Blueprint $table): void {
                $table->id();
                $table->unsignedBigInteger('store_id');
                $table->string('movement_type', 48);
                $table->string('source_type', 64);
                $table->unsignedBigInteger('source_id');
                $table->decimal('signed_amount', 14, 2);
                $table->unsignedBigInteger('recorded_by_user_id');
                $table->timestamp('posted_at');
                $table->timestamps();
            });

            $now = now();
            DB::table('users')->insert(['id' => 2, 'name' => 'Legacy manager', 'created_at' => $now, 'updated_at' => $now]);
            DB::table('stores')->insert(['id' => 4, 'name' => 'Legacy branch', 'created_at' => $now, 'updated_at' => $now]);
            DB::table('customers')->insert(['id' => 3, 'user_id' => 5, 'created_at' => $now, 'updated_at' => $now]);
            DB::table('products')->insert(['id' => 6, 'name' => 'Legacy tray', 'created_at' => $now, 'updated_at' => $now]);
            DB::table('carts')->insert(['id' => 9, 'customer_id' => 3, 'status' => 'completed', 'order_number' => 'ORD-LEGACY-009', 'created_at' => $now, 'updated_at' => $now]);
            DB::table('product_carts')->insert([
                'id' => 12,
                'cart_id' => 9,
                'product_id' => 6,
                'count' => 2,
                'sum_price' => 240,
                'product_snapshot' => json_encode(['name' => 'Legacy tray', 'price' => '120.00']),
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            DB::table('shippings')->insert(['id' => 8, 'cart_id' => 9, 'shipping_fee' => 25, 'created_at' => $now, 'updated_at' => $now]);
            DB::table('store_stock_balances')->insert(['id' => 19, 'product_id' => 6, 'store_id' => 4, 'quantity' => 12, 'reserved_quantity' => 3, 'created_at' => $now, 'updated_at' => $now]);
            DB::table('treasury_movements')->insert([
                'id' => 21,
                'store_id' => 4,
                'movement_type' => 'pos_sale',
                'source_type' => 'in_store_sale',
                'source_id' => 13,
                'signed_amount' => 75,
                'recorded_by_user_id' => 2,
                'posted_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $migration = require database_path('migrations/2026_11_16_000001_create_customer_return_workflows_and_damaged_inventory.php');
            $migration->up();

            $this->assertSame(1, DB::table('carts')->count());
            $this->assertSame('ORD-LEGACY-009', DB::table('carts')->value('order_number'));
            $this->assertSame(1, DB::table('product_carts')->count());
            $this->assertSame(12, (int) DB::table('product_carts')->value('id'));
            $this->assertSame('Legacy tray', json_decode(DB::table('product_carts')->value('product_snapshot'), true)['name']);
            $this->assertSame(25.0, (float) DB::table('shippings')->value('shipping_fee'));
            $this->assertSame(12, (int) DB::table('store_stock_balances')->value('quantity'));
            $this->assertSame(3, (int) DB::table('store_stock_balances')->value('reserved_quantity'));
            $this->assertSame(75.0, (float) DB::table('treasury_movements')->value('signed_amount'));
            $this->assertSame(0, DB::table('customer_return_requests')->count());
            $this->assertSame(0, DB::table('customer_return_visits')->count());
            $this->assertSame(0, DB::table('damaged_inventory_units')->count());

            DB::table('products')->where('id', 6)->update(['new_price' => 95.25, 'old_price' => 150]);
            DB::table('customer_return_visits')->insert(['id' => 1, 'cart_id' => 9, 'store_id' => 4, 'status' => 'confirmed']);
            DB::table('customer_return_visit_items')->insert([
                'id' => 1, 'customer_return_visit_id' => 1, 'product_cart_id' => 12, 'unit_ordinal' => 1,
                'product_snapshot' => json_encode(['price' => '120.00']), 'gross_unit_amount' => 120,
                'refundable_amount' => 110, 'decision' => 'accepted_damaged', 'reason' => 'arrival_damage',
            ]);
            $damage = [
                'product_id' => 6, 'product_name' => 'Legacy tray', 'classified_by_user_id' => 2,
                'classified_store_id' => 4, 'current_store_id' => 4,
            ];
            DB::table('damaged_inventory_units')->insert($damage + ['id' => 1, 'classification_reason' => 'arrival_damage', 'customer_return_visit_item_id' => 1]);
            DB::table('damaged_inventory_units')->insert($damage + ['id' => 2, 'classification_reason' => 'in_store_damage', 'status' => 'released']);

            $prices = require database_path('migrations/2026_12_16_000249_snapshot_damaged_unit_amounts.php');
            $prices->up();
            DB::table('products')->where('id', 6)->update(['new_price' => 75]);
            $this->assertSame(120.0, (float) DB::table('damaged_inventory_units')->where('id', 1)->value('unit_amount'));
            $this->assertSame(95.25, (float) DB::table('damaged_inventory_units')->where('id', 2)->value('unit_amount'));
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
