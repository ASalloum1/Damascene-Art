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
            $table->unique('cart_id');
        });
        Schema::table('order_refusals', function (Blueprint $table): void {
            // Historical receipts have no record of whether the courier was paid.
            $table->boolean('courier_payment_recorded')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('order_refusals', function (Blueprint $table): void {
            $table->dropColumn('courier_payment_recorded');
        });
        Schema::table('store_expenses', function (Blueprint $table): void {
            $table->dropUnique(['cart_id']);
            $table->dropConstrainedForeignId('cart_id');
        });
    }
};
