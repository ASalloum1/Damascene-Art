<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customer_return_visit_items', function (Blueprint $table): void {
            $table->decimal('refund_amount', 14, 2)->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('customer_return_visit_items')->whereNotNull('refund_amount')->exists()) {
            throw new RuntimeException('Preserve the recorded piece refunds before rolling back this migration.');
        }

        Schema::table('customer_return_visit_items', function (Blueprint $table): void {
            $table->dropColumn('refund_amount');
        });
    }
};
