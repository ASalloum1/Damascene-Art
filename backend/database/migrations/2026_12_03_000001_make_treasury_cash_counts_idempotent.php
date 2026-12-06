<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('treasury_cash_counts', function (Blueprint $table): void {
            $table->string('idempotency_key', 120)->nullable()->unique();
            $table->string('request_fingerprint', 64)->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('treasury_cash_counts')->whereNotNull('idempotency_key')->exists()) {
            throw new RuntimeException('Idempotent treasury cash counts exist; preserve their request identity before rolling back this migration.');
        }

        Schema::table('treasury_cash_counts', function (Blueprint $table): void {
            $table->dropUnique(['idempotency_key']);
            $table->dropColumn(['idempotency_key', 'request_fingerprint']);
        });
    }
};
