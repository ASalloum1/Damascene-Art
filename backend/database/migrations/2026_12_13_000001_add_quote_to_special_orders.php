<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec #245, prototype round 4: «أرسل السعر للزبون» keeps the price sent to the customer,
 * when and by whom. Apart from `agreed_price`, which only acceptance sets: the customer's
 * «طلباتي» and the log read the agreed price, and a quote is not an agreement yet.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('special_orders', function (Blueprint $table) {
            $table->decimal('quoted_price', 12, 2)->nullable();
            $table->timestamp('quoted_at')->nullable();
            $table->foreignId('quoted_by')->nullable()->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('special_orders', function (Blueprint $table) {
            $table->dropConstrainedForeignId('quoted_by');
            $table->dropColumn(['quoted_price', 'quoted_at']);
        });
    }
};
