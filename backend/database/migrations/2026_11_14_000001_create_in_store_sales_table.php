<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('in_store_sales', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_id')->constrained()->restrictOnDelete();
            $table->foreignId('confirmed_by_user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('confirmation_key');
            $table->char('request_fingerprint', 64);
            $table->decimal('subtotal', 14, 2);
            $table->decimal('total', 14, 2);
            $table->timestamp('confirmed_at');
            $table->timestamps();

            $table->unique(['store_id', 'confirmation_key']);
            $table->index(['store_id', 'confirmed_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('in_store_sales');
    }
};
