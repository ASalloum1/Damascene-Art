<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vendor_invoice_discount_corrections', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vendor_invoice_discount_id')->constrained()->restrictOnDelete();
            $table->foreignId('corrected_by_user_id')->constrained('users')->restrictOnDelete();
            $table->text('reason');
            $table->decimal('amount_before', 14, 2);
            $table->decimal('amount_after', 14, 2);
            $table->text('discount_reason_before');
            $table->text('discount_reason_after');
            $table->timestamp('corrected_at');
            $table->timestamp('created_at');

            $table->index(['vendor_invoice_discount_id', 'corrected_at'], 'vendor_discount_corrections_date_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_invoice_discount_corrections');
    }
};
