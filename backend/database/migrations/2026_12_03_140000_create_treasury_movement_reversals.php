<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('treasury_movement_reversals', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('treasury_movement_id')->constrained('treasury_movements')->restrictOnDelete();
            $table->string('original_source_type', 100);
            $table->unsignedBigInteger('original_source_id');
            $table->string('original_movement_type', 100);
            $table->string('original_reference', 32);
            $table->foreignId('store_id')->nullable()->constrained('stores')->restrictOnDelete();
            $table->foreignId('management_treasury_id')->nullable()->constrained('management_treasuries')->restrictOnDelete();
            $table->foreignId('reversed_by_user_id')->constrained('users')->restrictOnDelete();
            $table->string('reference', 32)->nullable()->unique();
            $table->decimal('store_expected_balance', 14, 2)->nullable();
            $table->decimal('management_expected_balance', 14, 2)->nullable();
            $table->decimal('store_balance_before', 14, 2)->nullable();
            $table->decimal('store_balance_after', 14, 2)->nullable();
            $table->decimal('management_balance_before', 14, 2)->nullable();
            $table->decimal('management_balance_after', 14, 2)->nullable();
            $table->decimal('store_signed_amount', 14, 2)->nullable();
            $table->decimal('management_signed_amount', 14, 2)->nullable();
            $table->string('idempotency_key', 120)->unique();
            $table->string('request_fingerprint', 64);
            $table->text('reason');
            $table->timestamp('posted_at');
            $table->timestamps();

            $table->unique(['original_source_type', 'original_source_id'], 'treasury_reversals_original_unique');
            $table->index(['store_id', 'posted_at']);
            $table->index(['management_treasury_id', 'posted_at']);
        });
    }

    public function down(): void
    {
        if (DB::table('treasury_movement_reversals')->exists()
            || DB::table('treasury_movements')->where('source_type', 'treasury_movement_reversal')->exists()) {
            throw new RuntimeException('Treasury movement reversals exist; export or resolve them before rolling back this migration.');
        }

        Schema::dropIfExists('treasury_movement_reversals');
    }
};
