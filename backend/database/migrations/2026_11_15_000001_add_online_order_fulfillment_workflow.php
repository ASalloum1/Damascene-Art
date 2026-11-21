<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_item_allocations', function (Blueprint $table): void {
            $table->string('fulfillment_status')->default('reserved')->index();
            $table->foreignId('handed_off_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('received_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('shortage_reported_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('replaced_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('replacement_for_allocation_id')->nullable()->constrained('order_item_allocations')->nullOnDelete();
            $table->foreignId('replaced_by_allocation_id')->nullable()->constrained('order_item_allocations')->nullOnDelete();
            $table->text('shortage_note')->nullable();
            $table->timestamp('handed_off_at')->nullable();
            $table->timestamp('received_at')->nullable();
            $table->timestamp('shortage_reported_at')->nullable();
            $table->timestamp('replaced_at')->nullable();
        });

        Schema::table('carts', function (Blueprint $table): void {
            $table->foreignId('shipped_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('cancelled_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('shipped_at')->nullable();
            $table->timestamp('cancelled_at')->nullable();
        });

        Schema::create('order_fulfillment_messages', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('order_item_allocation_id')->constrained('order_item_allocations')->cascadeOnDelete();
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('actor_name');
            $table->text('body');
            $table->timestamps();
        });

        DB::table('order_item_allocations')
            ->whereIn('store_id', DB::table('stores')->where('system_key', 'online-store')->select('id'))
            ->update(['fulfillment_status' => 'received']);
    }

    public function down(): void
    {
        Schema::dropIfExists('order_fulfillment_messages');

        Schema::table('carts', function (Blueprint $table): void {
            $table->dropForeign(['shipped_by_user_id']);
            $table->dropForeign(['cancelled_by_user_id']);
            $table->dropColumn(['shipped_by_user_id', 'cancelled_by_user_id', 'shipped_at', 'cancelled_at']);
        });

        Schema::table('order_item_allocations', function (Blueprint $table): void {
            $table->dropForeign(['handed_off_by_user_id']);
            $table->dropForeign(['received_by_user_id']);
            $table->dropForeign(['shortage_reported_by_user_id']);
            $table->dropForeign(['replaced_by_user_id']);
            $table->dropForeign(['replacement_for_allocation_id']);
            $table->dropForeign(['replaced_by_allocation_id']);
            $table->dropIndex(['fulfillment_status']);
            $table->dropColumn([
                'fulfillment_status',
                'handed_off_by_user_id',
                'received_by_user_id',
                'shortage_reported_by_user_id',
                'replaced_by_user_id',
                'replacement_for_allocation_id',
                'replaced_by_allocation_id',
                'shortage_note',
                'handed_off_at',
                'received_at',
                'shortage_reported_at',
                'replaced_at',
            ]);
        });
    }
};
