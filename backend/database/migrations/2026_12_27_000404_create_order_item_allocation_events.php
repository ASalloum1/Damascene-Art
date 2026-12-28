<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** What people did with the pieces of an order on their way to the online store. A hand-over can be taken back, so its row alone no longer tells the whole way (ADR 0064). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_item_allocation_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('order_item_allocation_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('event_type');
            $table->unsignedInteger('quantity');
            $table->string('idempotency_key')->nullable();
            $table->timestamps();

            $table->unique(['order_item_allocation_id', 'idempotency_key'], 'allocation_events_key_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_item_allocation_events');
    }
};
