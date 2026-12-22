<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * As for product and category names (ADR 0038): `{field}_en_auto_failed_source` keeps the Arabic
 * text whose answer was not a usable translation, so it is not sent again until it changes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            foreach (['name', 'address', 'description'] as $field) {
                $table->text($field.'_en_auto_failed_source')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->dropColumn(['name_en_auto_failed_source', 'address_en_auto_failed_source', 'description_en_auto_failed_source']);
        });
    }
};
