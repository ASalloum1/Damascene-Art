<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_requests', function (Blueprint $table): void {
            $table->id();
            $table->string('type');
            $table->string('status')->default('pending');
            $table->foreignId('requester_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('requester_name');
            $table->foreignId('reviewer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('reviewer_name')->nullable();
            $table->foreignId('store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('product_id')->nullable()->constrained('products')->nullOnDelete();
            $table->foreignId('resolved_product_id')->nullable()->constrained('products')->nullOnDelete();
            $table->unsignedInteger('quantity')->default(0);
            $table->json('proposal')->nullable();
            $table->string('decision')->nullable();
            $table->text('rejection_reason')->nullable();
            $table->json('impact_before')->nullable();
            $table->json('impact_after')->nullable();
            $table->timestamps();

            $table->index(['type', 'status']);
            $table->index(['requester_id', 'store_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_requests');
    }
};
