<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('store_stock_balances', function (Blueprint $table): void {
            $table->unsignedInteger('reserved_quantity')->default(0)->after('quantity');
        });

        Schema::create('stock_transfers', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('from_store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('to_store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('product_id')->nullable()->constrained()->nullOnDelete();
            $table->string('product_name');
            $table->string('product_image')->nullable();
            $table->unsignedInteger('quantity');
            $table->unsignedInteger('received_quantity')->default(0);
            $table->unsignedInteger('found_reported_quantity')->default(0);
            $table->unsignedInteger('found_resolved_quantity')->default(0);
            $table->unsignedInteger('lost_quantity')->default(0);
            $table->string('status')->default('awaiting_sender')->index();
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('shipped_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('shipped_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['from_store_id', 'status']);
            $table->index(['to_store_id', 'status']);
        });

        Schema::create('stock_transfer_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('stock_transfer_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('event_type');
            $table->unsignedInteger('quantity')->nullable();
            $table->text('reason')->nullable();
            $table->string('idempotency_key')->nullable();
            $table->timestamps();

            $table->unique(['stock_transfer_id', 'idempotency_key']);
            $table->index(['stock_transfer_id', 'event_type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_transfer_events');
        Schema::dropIfExists('stock_transfers');

        Schema::table('store_stock_balances', function (Blueprint $table): void {
            $table->dropColumn('reserved_quantity');
        });
    }
};
