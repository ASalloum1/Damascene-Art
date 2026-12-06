<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('management_treasury_spendings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('management_treasury_id')->constrained('management_treasuries')->restrictOnDelete();
            $table->foreignId('spent_by_user_id')->constrained('users')->restrictOnDelete();
            $table->string('reference', 32)->nullable()->unique();
            $table->string('category', 32);
            $table->decimal('amount', 14, 2);
            $table->decimal('expected_balance', 14, 2);
            $table->decimal('management_balance_before', 14, 2);
            $table->decimal('management_balance_after', 14, 2);
            $table->string('idempotency_key', 120)->unique();
            $table->string('request_fingerprint', 64);
            $table->text('note')->nullable();
            $table->timestamp('posted_at');
            $table->timestamps();

            $table->index(['management_treasury_id', 'posted_at']);
            $table->index(['category', 'posted_at']);
        });
    }

    public function down(): void
    {
        if (DB::table('management_treasury_spendings')->exists()
            || DB::table('treasury_movements')->where('source_type', 'management_treasury_spending')->exists()) {
            throw new RuntimeException('Management treasury spending data exists; export or resolve it before rolling back this migration.');
        }

        Schema::dropIfExists('management_treasury_spendings');
    }
};
