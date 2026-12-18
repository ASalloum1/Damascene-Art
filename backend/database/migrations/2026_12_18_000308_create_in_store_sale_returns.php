<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('in_store_sale_returns', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('in_store_sale_id')->constrained()->restrictOnDelete();
            $table->foreignId('store_id')->constrained()->restrictOnDelete();
            $table->foreignId('created_by_user_id')->constrained('users')->restrictOnDelete();
            $table->enum('status', ['draft', 'confirmed'])->default('draft');
            $table->unsignedInteger('revision')->default(1);
            $table->foreignId('confirmed_by_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('confirmed_at')->nullable();
            $table->decimal('actual_paid', 14, 2)->nullable();
            $table->timestamps();
            $table->index(['store_id', 'status', 'confirmed_at'], 'pos_return_history');
        });

        Schema::create('in_store_sale_return_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('in_store_sale_return_id')->constrained()->cascadeOnDelete();
            $table->foreignId('sale_item_id')->constrained('in_store_sale_items')->restrictOnDelete();
            $table->unsignedInteger('unit_ordinal');
            $table->enum('outcome', ['sellable', 'damaged', 'rejected']);
            $table->decimal('share', 14, 2);
            $table->decimal('amount', 14, 2);
            $table->timestamps();
            $table->unique(['in_store_sale_return_id', 'sale_item_id', 'unit_ordinal'], 'pos_return_piece');
        });

        Schema::create('in_store_sale_acceptances', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('return_item_id')->unique()->constrained('in_store_sale_return_items')->restrictOnDelete();
            $table->foreignId('sale_item_id')->constrained('in_store_sale_items')->restrictOnDelete();
            $table->unsignedInteger('unit_ordinal');
            $table->unique(['sale_item_id', 'unit_ordinal'], 'pos_accepted_once');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('in_store_sale_acceptances');
        Schema::dropIfExists('in_store_sale_return_items');
        Schema::dropIfExists('in_store_sale_returns');
    }
};
