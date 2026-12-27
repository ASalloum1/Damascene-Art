<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** What went missing between a place and the online store is followed up as a transfer that is short (ADR 0064). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stock_transfers', function (Blueprint $table): void {
            $table->foreignId('order_item_allocation_id')->nullable()->unique()->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('stock_transfers', function (Blueprint $table): void {
            $table->dropUnique(['order_item_allocation_id']);
            $table->dropConstrainedForeignId('order_item_allocation_id');
        });
    }
};
