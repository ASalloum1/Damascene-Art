<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('carts', function (Blueprint $table) {
            // How many times the customer asked for the invoice again, and on which day in site time.
            $table->date('invoice_resent_on')->nullable();
            $table->unsignedTinyInteger('invoice_resends')->default(0);
        });
    }

    public function down(): void
    {
        Schema::table('carts', function (Blueprint $table) {
            $table->dropColumn(['invoice_resent_on', 'invoice_resends']);
        });
    }
};
