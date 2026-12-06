<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('treasury_variance_adjustments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('treasury_cash_count_id')->constrained('treasury_cash_counts')->restrictOnDelete();
            $table->foreignId('adjusted_by_user_id')->constrained('users')->restrictOnDelete();
            $table->string('reference', 32)->nullable()->unique();
            $table->decimal('variance_amount', 14, 2);
            $table->decimal('expected_balance', 14, 2);
            $table->decimal('site_balance_before', 14, 2);
            $table->decimal('site_balance_after', 14, 2);
            $table->string('idempotency_key', 120)->unique();
            $table->string('request_fingerprint', 64);
            $table->text('reason');
            $table->timestamp('posted_at');
            $table->timestamps();

            $table->index(['store_id', 'posted_at']);
            $table->index(['treasury_cash_count_id', 'id']);
        });
    }

    public function down(): void
    {
        if (DB::table('treasury_variance_adjustments')->exists()
            || DB::table('treasury_movements')->where('source_type', 'treasury_variance_adjustment')->exists()) {
            throw new RuntimeException('Treasury variance adjustments exist; export or resolve them before rolling back this migration.');
        }

        Schema::dropIfExists('treasury_variance_adjustments');
    }
};
