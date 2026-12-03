<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('treasury_fundings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('management_treasury_id')->constrained('management_treasuries')->restrictOnDelete();
            $table->foreignId('destination_store_id')->constrained('stores')->restrictOnDelete();
            $table->foreignId('funded_by_user_id')->constrained('users')->restrictOnDelete();
            $table->string('reference', 32)->nullable()->unique();
            $table->decimal('amount', 14, 2);
            $table->decimal('management_expected_balance', 14, 2);
            $table->decimal('store_expected_balance', 14, 2);
            $table->decimal('management_balance_before', 14, 2);
            $table->decimal('management_balance_after', 14, 2);
            $table->decimal('store_balance_before', 14, 2);
            $table->decimal('store_balance_after', 14, 2);
            $table->string('idempotency_key', 120)->unique();
            $table->string('request_fingerprint', 64);
            $table->text('note')->nullable();
            $table->timestamp('posted_at');
            $table->timestamps();

            $table->index(['destination_store_id', 'posted_at']);
            $table->index(['management_treasury_id', 'posted_at']);
        });
    }

    public function down(): void
    {
        if (DB::table('treasury_fundings')->exists()
            || DB::table('treasury_movements')->where('source_type', 'site_cash_funding')->exists()) {
            throw new RuntimeException('Treasury funding data exists; export or resolve it before rolling back this migration.');
        }

        Schema::dropIfExists('treasury_fundings');
    }
};
