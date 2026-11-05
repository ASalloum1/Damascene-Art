<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customer_scene_edits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained('customers')->cascadeOnDelete();
            $table->string('image_path');
            $table->text('prompt');
            $table->string('source_type');
            $table->foreignId('source_product_id')->nullable()->constrained('products')->nullOnDelete();
            // Server-side telemetry only; never returned to the browser.
            $table->string('model')->nullable();
            $table->unsignedInteger('input_tokens')->default(0);
            $table->unsignedInteger('output_tokens')->default(0);
            $table->boolean('used_in_order')->default(false);
            $table->timestamp('used_in_order_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_scene_edits');
    }
};
