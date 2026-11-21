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
            $table->index('fulfills_visit_item_id', 'return_visit_fulfilled_promise_index');
        });
        Schema::table('customer_return_visit_items', function (Blueprint $table): void {
            $table->dropUnique('return_visit_fulfilled_promise_unique');
        });
    }

    public function down(): void
    {
        if (DB::table('customer_return_visit_items')->whereNotNull('fulfills_visit_item_id')
            ->groupBy('fulfills_visit_item_id')->havingRaw('COUNT(*) > 1')->exists()) {
            throw new RuntimeException('Resolve duplicate promise drafts before rolling back this migration.');
        }
        Schema::table('customer_return_visit_items', function (Blueprint $table): void {
            $table->unique('fulfills_visit_item_id', 'return_visit_fulfilled_promise_unique');
        });
        Schema::table('customer_return_visit_items', function (Blueprint $table): void {
            $table->dropIndex('return_visit_fulfilled_promise_index');
        });
    }
};
