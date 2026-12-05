<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('product_requests', function (Blueprint $table): void {
            $table->text('restock_close_reason')->nullable();
            $table->unsignedInteger('restock_closed_quantity')->nullable();
        });

        Schema::create('restock_request_allocations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_request_id')->constrained('product_requests')->cascadeOnDelete();
            $table->foreignId('stock_transfer_id')->unique()->constrained('stock_transfers')->restrictOnDelete();
            $table->foreignId('source_store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedInteger('quantity');
            $table->string('idempotency_key', 120);
            $table->timestamps();

            $table->unique(['product_request_id', 'idempotency_key']);
            $table->index(['product_request_id', 'source_store_id']);
        });

        Schema::create('restock_request_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_request_id')->constrained('product_requests')->cascadeOnDelete();
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('allocation_id')->nullable()->constrained('restock_request_allocations')->nullOnDelete();
            $table->string('actor_name');
            $table->string('action');
            $table->text('reason')->nullable();
            $table->string('idempotency_key', 120);
            $table->timestamps();

            $table->unique(['product_request_id', 'idempotency_key']);
            $table->index(['product_request_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('restock_request_events');
        Schema::dropIfExists('restock_request_allocations');

        Schema::table('product_requests', function (Blueprint $table): void {
            $table->dropColumn(['restock_close_reason', 'restock_closed_quantity']);
        });
    }
};
