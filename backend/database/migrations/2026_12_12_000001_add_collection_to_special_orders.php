<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec #245 (#263): the admin records the amount actually collected for an accepted
 * custom order or wholesale request when moving it to «تم التسليم», in US dollars.
 * The log counts it by `collected_at`. No link to the management treasury yet (#256).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('special_orders', function (Blueprint $table) {
            $table->decimal('collected_amount', 12, 2)->nullable();
            $table->timestamp('collected_at')->nullable()->index();
            $table->foreignId('collected_by')->nullable()->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('special_orders', function (Blueprint $table) {
            $table->dropConstrainedForeignId('collected_by');
            $table->dropIndex(['collected_at']);
            $table->dropColumn(['collected_amount', 'collected_at']);
        });
    }
};
