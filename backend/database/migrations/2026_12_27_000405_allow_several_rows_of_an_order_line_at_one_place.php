<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** When one of two pieces is missing, the good one goes on in its own row, at the same place (ADR 0064). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_item_allocations', function (Blueprint $table): void {
            $table->index(['product_cart_id', 'store_id']);
            $table->dropUnique(['product_cart_id', 'store_id', 'stock_type']);
        });
    }

    public function down(): void
    {
        Schema::table('order_item_allocations', function (Blueprint $table): void {
            $table->unique(['product_cart_id', 'store_id', 'stock_type']);
            $table->dropIndex(['product_cart_id', 'store_id']);
        });
    }
};
