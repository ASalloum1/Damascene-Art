<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('store_expenses', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_id')->constrained()->restrictOnDelete();
            $table->foreignId('recorded_by_user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('request_key');
            $table->string('request_fingerprint', 64);
            $table->string('description');
            $table->string('category', 32);
            $table->decimal('amount', 14, 2);
            $table->timestamp('paid_at');
            $table->timestamps();

            $table->unique(['store_id', 'request_key'], 'store_expenses_store_request_unique');
            $table->index(['store_id', 'paid_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('store_expenses');
    }
};
