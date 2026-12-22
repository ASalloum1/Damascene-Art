<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * #297: who recorded a shipped order's delivery (its date is the existing completed_at),
 * when a parcel was refused at the door, and the refusal itself: one per order, with the
 * reason, an optional note and where the courier returns the parcel. Receipt and the
 * per-unit inspection come later (#302); no stock moves until then.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('carts', function (Blueprint $table) {
            $table->foreignId('delivered_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('refused_at')->nullable();
        });

        Schema::create('order_refusals', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cart_id')->unique()->constrained('carts')->cascadeOnDelete();
            $table->string('reason', 16);
            $table->text('note')->nullable();
            $table->foreignId('destination_store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('refused_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('refused_at');
            $table->foreignId('received_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('received_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_refusals');
        Schema::table('carts', function (Blueprint $table) {
            $table->dropForeign(['delivered_by_user_id']);
            $table->dropColumn(['delivered_by_user_id', 'refused_at']);
        });
    }
};
