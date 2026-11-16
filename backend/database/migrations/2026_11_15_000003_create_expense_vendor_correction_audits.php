<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('store_expense_corrections', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_expense_id')->constrained()->restrictOnDelete();
            $table->foreignId('corrected_by_user_id')->constrained('users')->restrictOnDelete();
            $table->text('reason');
            $table->string('description_before');
            $table->string('description_after');
            $table->string('category_before', 32);
            $table->string('category_after', 32);
            $table->decimal('amount_before', 14, 2);
            $table->decimal('amount_after', 14, 2);
            $table->timestamp('corrected_at');
            $table->timestamp('created_at');

            $table->index(['store_expense_id', 'corrected_at']);
        });

        Schema::create('vendor_invoice_payment_corrections', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vendor_invoice_payment_id')->constrained()->restrictOnDelete();
            $table->foreignId('corrected_by_user_id')->constrained('users')->restrictOnDelete();
            $table->text('reason');
            $table->decimal('amount_before', 14, 2);
            $table->decimal('amount_after', 14, 2);
            $table->text('note_before')->nullable();
            $table->text('note_after')->nullable();
            $table->timestamp('corrected_at');
            $table->timestamp('created_at');

            $table->index(['vendor_invoice_payment_id', 'corrected_at'], 'vendor_payment_corrections_date_index');
        });

        Schema::create('vendor_invoice_note_corrections', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vendor_invoice_note_id')->constrained()->restrictOnDelete();
            $table->foreignId('corrected_by_user_id')->constrained('users')->restrictOnDelete();
            $table->text('reason');
            $table->text('body_before');
            $table->text('body_after');
            $table->timestamp('corrected_at');
            $table->timestamp('created_at');

            $table->index(['vendor_invoice_note_id', 'corrected_at'], 'vendor_note_corrections_date_index');
        });

        Schema::create('vendor_invoice_status_changes', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vendor_invoice_id')->constrained()->restrictOnDelete();
            $table->foreignId('changed_by_user_id')->constrained('users')->restrictOnDelete();
            $table->string('status_before', 32);
            $table->string('status_after', 32);
            $table->text('hold_reason_before')->nullable();
            $table->text('hold_reason_after')->nullable();
            $table->timestamp('changed_at');
            $table->timestamp('created_at');

            $table->index(['vendor_invoice_id', 'changed_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_invoice_status_changes');
        Schema::dropIfExists('vendor_invoice_note_corrections');
        Schema::dropIfExists('vendor_invoice_payment_corrections');
        Schema::dropIfExists('store_expense_corrections');
    }
};
