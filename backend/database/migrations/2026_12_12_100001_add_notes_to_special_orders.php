<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec #245, owner decision 58 (12 Dec 2026): a wholesale request's «ملاحظات على الطلب»
 * adds «أخرى», whose note the admin reads under «ملاحظات الزبون». Null without «أخرى»
 * and on a custom order.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('special_orders', function (Blueprint $table) {
            $table->text('notes')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('special_orders', function (Blueprint $table) {
            $table->dropColumn('notes');
        });
    }
};
