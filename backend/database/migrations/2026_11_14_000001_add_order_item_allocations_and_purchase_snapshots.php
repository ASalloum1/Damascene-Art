<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('product_carts', function (Blueprint $table): void {
            $table->json('product_snapshot')->nullable();
        });

        Schema::table('shippings', function (Blueprint $table): void {
            $table->decimal('shipping_fee', 12, 2)->nullable();
        });

        Schema::table('online_source_preferences', function (Blueprint $table): void {
            $table->unsignedInteger('sort_order')->nullable();
        });

        Schema::create('order_item_allocations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_cart_id')->constrained('product_carts')->cascadeOnDelete();
            $table->foreignId('store_id')->constrained('stores')->restrictOnDelete();
            $table->unsignedInteger('quantity');
            $table->string('stock_type')->default('location');
            $table->timestamps();
            $table->unique(['product_cart_id', 'store_id', 'stock_type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_item_allocations');
        Schema::table('online_source_preferences', function (Blueprint $table): void {
            $table->dropColumn('sort_order');
        });
        Schema::table('shippings', function (Blueprint $table): void {
            $table->dropColumn('shipping_fee');
        });
        Schema::table('product_carts', function (Blueprint $table): void {
            $table->dropColumn('product_snapshot');
        });
    }
};
