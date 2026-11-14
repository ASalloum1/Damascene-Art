<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('treasury_movements', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_id')->constrained()->restrictOnDelete();
            $table->string('movement_type', 48);
            $table->string('source_type', 64);
            $table->unsignedBigInteger('source_id');
            $table->decimal('signed_amount', 14, 2);
            $table->foreignId('recorded_by_user_id')->constrained('users')->restrictOnDelete();
            $table->timestamp('posted_at');
            $table->timestamps();

            $table->unique(['source_type', 'source_id', 'movement_type'], 'treasury_movements_source_event_unique');
            $table->index(['store_id', 'posted_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('treasury_movements');
    }
};
