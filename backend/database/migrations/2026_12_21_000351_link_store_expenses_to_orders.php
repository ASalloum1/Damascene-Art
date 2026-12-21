<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('store_expenses', function (Blueprint $table): void {
            $table->foreignId('cart_id')->nullable()->constrained('carts')->restrictOnDelete();
            $table->index(['cart_id', 'store_id']);
        });
    }

    public function down(): void
    {
        Schema::table('store_expenses', function (Blueprint $table): void {
            $table->dropIndex(['cart_id', 'store_id']);
            $table->dropConstrainedForeignId('cart_id');
        });
    }
};
