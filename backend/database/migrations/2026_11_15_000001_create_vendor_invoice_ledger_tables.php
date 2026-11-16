<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vendors', function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('normalized_name')->unique();
            $table->timestamps();
        });

        Schema::create('vendor_invoices', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_id')->constrained()->restrictOnDelete();
            $table->foreignId('vendor_id')->constrained()->restrictOnDelete();
            $table->foreignId('recorded_by_user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('request_key');
            $table->string('request_fingerprint', 64);
            $table->decimal('total_amount', 14, 2);
            $table->string('status', 16)->default('open');
            $table->text('hold_reason')->nullable();
            $table->timestamp('received_at');
            $table->timestamps();

            $table->unique(['store_id', 'request_key'], 'vendor_invoices_store_request_unique');
            $table->index(['store_id', 'status', 'received_at']);
        });

        Schema::create('vendor_invoice_payments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vendor_invoice_id')->constrained()->restrictOnDelete();
            $table->foreignId('recorded_by_user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('request_key');
            $table->string('request_fingerprint', 64);
            $table->decimal('amount', 14, 2);
            $table->text('note')->nullable();
            $table->timestamp('paid_at');
            $table->timestamps();

            $table->unique(['vendor_invoice_id', 'request_key'], 'vendor_invoice_payments_request_unique');
            $table->index(['vendor_invoice_id', 'paid_at']);
        });

        Schema::create('vendor_invoice_notes', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vendor_invoice_id')->constrained()->restrictOnDelete();
            $table->foreignId('recorded_by_user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('request_key');
            $table->string('request_fingerprint', 64);
            $table->text('body');
            $table->timestamps();

            $table->unique(['vendor_invoice_id', 'request_key'], 'vendor_invoice_notes_request_unique');
            $table->index(['vendor_invoice_id', 'created_at']);
        });

        Schema::create('vendor_invoice_discounts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vendor_invoice_id')->constrained()->restrictOnDelete();
            $table->foreignId('recorded_by_user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('request_key');
            $table->string('request_fingerprint', 64);
            $table->decimal('amount', 14, 2);
            $table->text('reason');
            $table->timestamps();

            $table->unique(['vendor_invoice_id', 'request_key'], 'vendor_invoice_discounts_request_unique');
            $table->index(['vendor_invoice_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_invoice_discounts');
        Schema::dropIfExists('vendor_invoice_notes');
        Schema::dropIfExists('vendor_invoice_payments');
        Schema::dropIfExists('vendor_invoices');
        Schema::dropIfExists('vendors');
    }
};
