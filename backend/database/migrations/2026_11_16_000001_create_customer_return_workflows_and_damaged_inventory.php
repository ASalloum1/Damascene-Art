<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customer_return_requests', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('cart_id')->constrained('carts')->restrictOnDelete();
            $table->foreignId('customer_id')->constrained('customers')->restrictOnDelete();
            $table->string('reference_code', 32)->unique();
            $table->string('status', 24)->default('open')->index();
            $table->timestamp('submitted_at');
            $table->timestamp('closed_at')->nullable();
            $table->foreignId('closed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['cart_id', 'status']);
        });

        Schema::create('customer_return_request_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('customer_return_request_id')->constrained()->restrictOnDelete();
            $table->foreignId('product_cart_id')->constrained('product_carts')->restrictOnDelete();
            $table->unsignedInteger('unit_ordinal');
            $table->string('reason', 48);
            $table->text('note')->nullable();
            $table->string('status', 24)->default('requested')->index();
            $table->timestamps();

            $table->unique(['customer_return_request_id', 'product_cart_id', 'unit_ordinal'], 'return_request_unit_unique');
        });

        Schema::create('customer_return_visits', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('cart_id')->constrained('carts')->restrictOnDelete();
            $table->foreignId('store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('customer_return_request_id')->nullable()->constrained()->nullOnDelete();
            $table->string('status', 24)->default('draft')->index();
            $table->decimal('merchandise_due_amount', 14, 2)->default(0);
            $table->decimal('shipping_due_amount', 14, 2)->default(0);
            $table->decimal('due_amount', 14, 2)->default(0);
            $table->decimal('actual_paid', 14, 2)->nullable();
            $table->timestamp('shipping_claimed_at')->nullable();
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('confirmed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('confirmed_at')->nullable();
            $table->timestamps();

            $table->index(['cart_id', 'status']);
            $table->index(['store_id', 'status']);
        });

        Schema::create('customer_return_visit_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('customer_return_visit_id')->constrained()->restrictOnDelete();
            $table->foreignId('product_cart_id')->constrained('product_carts')->restrictOnDelete();
            $table->unsignedInteger('unit_ordinal');
            $table->foreignId('customer_return_request_item_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('fulfills_visit_item_id')->nullable()->constrained('customer_return_visit_items')->nullOnDelete();
            $table->json('product_snapshot');
            $table->decimal('gross_unit_amount', 14, 2);
            $table->decimal('refundable_amount', 14, 2);
            $table->string('decision', 32);
            $table->string('reason', 48);
            $table->text('note')->nullable();
            $table->string('promise_resolution', 24)->nullable();
            $table->text('promise_resolution_note')->nullable();
            $table->foreignId('promise_resolved_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('promise_resolved_at')->nullable();
            $table->foreignId('fulfilled_by_visit_item_id')->nullable()->constrained('customer_return_visit_items')->nullOnDelete();
            $table->timestamps();

            $table->unique(['customer_return_visit_id', 'product_cart_id', 'unit_ordinal'], 'return_visit_unit_unique');
            $table->unique('fulfills_visit_item_id', 'return_visit_fulfilled_promise_unique');
            $table->index(['product_cart_id', 'unit_ordinal', 'decision']);
        });

        Schema::create('customer_return_unit_acceptances', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_cart_id')->constrained('product_carts')->restrictOnDelete();
            $table->unsignedInteger('unit_ordinal');
            $table->foreignId('customer_return_visit_item_id')->unique()->constrained()->restrictOnDelete();
            $table->foreignId('store_id')->constrained('stores')->restrictOnDelete();
            $table->string('decision', 32);
            $table->decimal('refundable_amount', 14, 2);
            $table->timestamp('accepted_at');
            $table->timestamps();

            $table->unique(['product_cart_id', 'unit_ordinal'], 'return_accepted_unit_unique');
            $table->index(['store_id', 'accepted_at']);
        });

        Schema::create('damaged_inventory_units', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('product_cart_id')->nullable()->constrained('product_carts')->nullOnDelete();
            $table->foreignId('customer_return_visit_item_id')->nullable()->unique()->constrained()->restrictOnDelete();
            $table->string('product_name');
            $table->string('product_image')->nullable();
            $table->string('classification_reason', 48);
            $table->foreignId('classified_by_user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('classified_store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('current_store_id')->constrained('stores')->restrictOnDelete();
            $table->string('status', 24)->default('damaged')->index();
            $table->foreignId('repair_received_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('repair_received_store_id')->nullable()->constrained('stores')->nullOnDelete();
            $table->timestamp('repair_received_at')->nullable();
            $table->text('repair_note')->nullable();
            $table->timestamp('released_to_stock_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'current_store_id']);
            $table->index(['classified_store_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('damaged_inventory_units');
        Schema::dropIfExists('customer_return_unit_acceptances');
        Schema::dropIfExists('customer_return_visit_items');
        Schema::dropIfExists('customer_return_visits');
        Schema::dropIfExists('customer_return_request_items');
        Schema::dropIfExists('customer_return_requests');
    }
};
