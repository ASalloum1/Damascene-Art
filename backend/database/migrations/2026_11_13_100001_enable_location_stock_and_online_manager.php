<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stores', function (Blueprint $table): void {
            $table->unsignedBigInteger('store_manager_id')->nullable()->change();
            $table->string('kind')->default('physical');
            $table->string('system_key')->nullable()->unique();
        });

        $now = now();
        DB::table('stores')->insertOrIgnore([
            [
                'store_manager_id' => null,
                'name' => 'المستودع المركزي',
                'kind' => 'warehouse',
                'system_key' => 'central-warehouse',
                'status' => 'active',
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'store_manager_id' => null,
                'name' => 'المتجر الإلكتروني',
                'kind' => 'online',
                'system_key' => 'online-store',
                'status' => 'active',
                'created_at' => $now,
                'updated_at' => $now,
            ],
        ]);

        Schema::create('store_stock_balances', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('store_id')->constrained()->restrictOnDelete();
            $table->unsignedInteger('quantity')->default(0);
            $table->timestamps();
            $table->unique(['product_id', 'store_id']);
        });

        Schema::create('online_source_preferences', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_id')->constrained()->cascadeOnDelete();
            $table->boolean('enabled')->default(false);
            $table->timestamps();
            $table->unique('store_id');
        });

        Schema::create('online_product_source_preferences', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('store_id')->constrained()->cascadeOnDelete();
            $table->boolean('visible')->default(false);
            $table->timestamps();
            $table->unique(['product_id', 'store_id']);
        });

        Schema::create('online_warehouse_allowances', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('granted_quantity')->default(0);
            $table->unsignedInteger('consumed_quantity')->default(0);
            $table->timestamps();
            $table->unique('product_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('online_warehouse_allowances');
        Schema::dropIfExists('online_product_source_preferences');
        Schema::dropIfExists('online_source_preferences');
        Schema::dropIfExists('store_stock_balances');

        DB::table('stores')
            ->whereIn('system_key', ['central-warehouse', 'online-store'])
            ->delete();

        Schema::table('stores', function (Blueprint $table): void {
            $table->unsignedBigInteger('store_manager_id')->nullable(false)->change();
            $table->dropUnique(['system_key']);
            $table->dropColumn(['system_key', 'kind']);
        });
    }
};
