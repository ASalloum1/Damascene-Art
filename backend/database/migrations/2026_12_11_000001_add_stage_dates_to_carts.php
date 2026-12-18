<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * When an order reached each tracking stage (#253). `placed_at`, `shipped_at` and
 * `cancelled_at` already exist; these add the other stages. Orders placed before
 * this change keep no date for them: the customer sees no date rather than a guess.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('carts', function (Blueprint $table) {
            $table->timestamp('processing_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('returned_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('carts', function (Blueprint $table) {
            $table->dropColumn(['processing_at', 'completed_at', 'returned_at']);
        });
    }
};
