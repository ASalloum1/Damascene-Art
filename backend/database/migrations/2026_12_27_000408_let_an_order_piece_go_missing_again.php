<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A piece that its place found goes back to its order, and can be missing once more: each time has a follow-up of its own (ADR 0064). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stock_transfers', function (Blueprint $table): void {
            $table->dropUnique(['order_item_allocation_id']);
            $table->index('order_item_allocation_id');
        });
    }

    public function down(): void
    {
        Schema::table('stock_transfers', function (Blueprint $table): void {
            $table->dropIndex(['order_item_allocation_id']);
            $table->unique('order_item_allocation_id');
        });
    }
};
