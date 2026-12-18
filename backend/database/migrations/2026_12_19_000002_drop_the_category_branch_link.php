<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * #328 (ADR 0043): categories belong to the whole catalog and a product's
 * locations come from its stock rows, so `categories.store_id` goes. On SQLite,
 * Laravel rebuilds the categories table with foreign keys off, so no product
 * loses its category.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('categories', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('store_id');
        });
    }

    /**
     * The link comes back empty: nothing records which branch a category had.
     * The 2026_12_15 migration's down() then refuses to make it required.
     */
    public function down(): void
    {
        Schema::table('categories', function (Blueprint $table): void {
            $table->foreignId('store_id')->nullable()->after('id')->constrained('stores')->cascadeOnDelete();
        });
    }
};
