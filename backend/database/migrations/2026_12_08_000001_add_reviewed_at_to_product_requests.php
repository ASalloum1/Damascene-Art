<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Rows decided before this column existed stay null: pre-production data is experimental (ADR 0006).
        Schema::table('product_requests', function (Blueprint $table): void {
            $table->timestamp('reviewed_at')->nullable()->after('reviewer_name');
        });
    }

    public function down(): void
    {
        Schema::table('product_requests', function (Blueprint $table): void {
            $table->dropColumn('reviewed_at');
        });
    }
};
