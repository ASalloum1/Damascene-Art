<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('carts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained('customers')->cascadeOnDelete();
            $table->string('status')->nullable();
            $table->text('feedback')->nullable();
            $table->smallInteger('rate')->nullable();
            $table->text('note')->nullable();
            $table->string('secondary_phone')->nullable();
            $table->string('coupon_name')->nullable();
            $table->decimal('total_price_after_coupon', 12, 2)->nullable();
            $table->decimal('total_price_before_coupon', 12, 2)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('carts');
    }
};
