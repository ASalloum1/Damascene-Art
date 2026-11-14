<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('in_store_sale_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('in_store_sale_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->nullable()->constrained()->nullOnDelete();
            $table->string('product_name');
            $table->unsignedInteger('quantity');
            $table->decimal('catalog_unit_price', 14, 2);
            $table->decimal('unit_price', 14, 2);
            $table->decimal('line_total', 14, 2);
            $table->timestamps();

            $table->index(['product_id', 'in_store_sale_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('in_store_sale_items');
    }
};
