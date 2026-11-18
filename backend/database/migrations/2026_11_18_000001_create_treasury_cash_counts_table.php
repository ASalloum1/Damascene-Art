<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('treasury_cash_counts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_id')->constrained()->restrictOnDelete();
            $table->decimal('actual_amount', 14, 2);
            $table->decimal('calculated_amount', 14, 2);
            $table->decimal('variance_amount', 14, 2);
            $table->foreignId('counted_by_user_id')->constrained('users')->restrictOnDelete();
            $table->timestamp('counted_at');
            $table->timestamps();

            $table->index(['store_id', 'counted_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('treasury_cash_counts');
    }
};
