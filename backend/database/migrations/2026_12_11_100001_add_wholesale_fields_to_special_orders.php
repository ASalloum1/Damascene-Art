<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec #245 (#259): the fields of a wholesale request («طلب جملة»), as the approved
 * form C asks for them (#244, 59788eac): the organization, the phone the team calls,
 * the delivery city and optional date, the budget's basis and the extras. They stay
 * null on a custom order. The contact's name and email come from the customer's account.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('special_orders', function (Blueprint $table) {
            $table->string('organization_name', 120)->nullable();
            $table->string('organization_type', 20)->nullable();
            $table->string('contact_phone', 30)->nullable();
            $table->string('delivery_city', 80)->nullable();
            $table->date('delivery_date')->nullable();
            // `total` or `unit`; null without a budget.
            $table->string('budget_basis', 10)->nullable();
            $table->json('customizations')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('special_orders', function (Blueprint $table) {
            $table->dropColumn([
                'organization_name',
                'organization_type',
                'contact_phone',
                'delivery_city',
                'delivery_date',
                'budget_basis',
                'customizations',
            ]);
        });
    }
};
