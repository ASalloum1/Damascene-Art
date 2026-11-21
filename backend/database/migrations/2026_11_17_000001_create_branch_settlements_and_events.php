<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branch_settlements', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('online_store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('branch_store_id')->constrained('stores')->restrictOnDelete();
            $table->decimal('sent_amount', 14, 2);
            $table->foreignId('sent_by_user_id')->constrained('users')->restrictOnDelete();
            $table->string('idempotency_key', 120);
            $table->string('request_fingerprint', 64);
            $table->timestamp('sent_at');
            $table->timestamps();

            $table->unique(['online_store_id', 'idempotency_key'], 'branch_settlement_send_key_unique');
            $table->index(['branch_store_id', 'id']);
            $table->index(['online_store_id', 'id']);
        });

        Schema::create('branch_settlement_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('branch_settlement_id')->constrained()->restrictOnDelete();
            $table->string('event_type', 32);
            $table->decimal('amount', 14, 2);
            $table->foreignId('recorded_by_user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('actual_recipient_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->foreignId('received_at_store_id')->nullable()->constrained('stores')->restrictOnDelete();
            $table->text('reason')->nullable();
            $table->string('idempotency_key', 120);
            $table->string('request_fingerprint', 64);
            $table->timestamps();

            $table->unique(['branch_settlement_id', 'idempotency_key'], 'branch_settlement_event_key_unique');
            $table->index(['branch_settlement_id', 'event_type', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('branch_settlement_events');
        Schema::dropIfExists('branch_settlements');
    }
};
