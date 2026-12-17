<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * No product is ever deleted with its category (#320): deleting a category row leaves its
 * products «غير مصنف». On SQLite, Laravel rebuilds the products table with foreign keys off.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->replaceCategoryKey(nullOnDelete: true);
    }

    public function down(): void
    {
        $this->replaceCategoryKey(nullOnDelete: false);
    }

    private function replaceCategoryKey(bool $nullOnDelete): void
    {
        Schema::table('products', function (Blueprint $table) use ($nullOnDelete): void {
            $table->dropForeign(['category_id']);
            $key = $table->foreign('category_id')->references('id')->on('categories');
            $nullOnDelete ? $key->nullOnDelete() : $key->cascadeOnDelete();
        });
    }
};
