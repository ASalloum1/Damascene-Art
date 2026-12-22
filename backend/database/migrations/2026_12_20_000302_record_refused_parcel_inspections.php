<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * #302: the receiver of a refused parcel inspects every purchased unit once. A unit is an
 * order line plus its 1-based ordinal (ADR 0011). A damaged unit enters damaged inventory
 * linked to its inspection row, so it can be created only once.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_refusal_units', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_refusal_id')->constrained('order_refusals')->cascadeOnDelete();
            $table->foreignId('product_cart_id')->constrained('product_carts')->cascadeOnDelete();
            $table->unsignedInteger('unit_ordinal');
            $table->string('condition', 16);
            $table->text('note')->nullable();
            $table->timestamps();
            $table->unique(['product_cart_id', 'unit_ordinal'], 'order_refusal_unit_unique');
        });

        Schema::table('damaged_inventory_units', function (Blueprint $table) {
            $table->foreignId('order_refusal_unit_id')->nullable()->unique()->constrained('order_refusal_units')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('damaged_inventory_units', function (Blueprint $table) {
            $table->dropForeign(['order_refusal_unit_id']);
            $table->dropUnique(['order_refusal_unit_id']);
            $table->dropColumn('order_refusal_unit_id');
        });
        Schema::dropIfExists('order_refusal_units');
    }
};
