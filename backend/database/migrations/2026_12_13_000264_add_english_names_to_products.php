<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * #264 (ADR 0038): a product's English name. `name_en` is what staff write; without it,
 * `name_en_auto` keeps the chatbot service's translation of the Arabic name, and
 * `name_en_auto_source` the Arabic name it was made from, so a translation of an older
 * name is never shown. `name_en_auto_failed_source` keeps an Arabic name whose answer was
 * not a name, so it is not sent again until it changes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->string('name_en', 70)->nullable()->after('name');
            $table->string('name_en_auto', 70)->nullable()->after('name_en');
            $table->string('name_en_auto_source')->nullable()->after('name_en_auto');
            $table->string('name_en_auto_failed_source')->nullable()->after('name_en_auto_source');
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->dropColumn(['name_en', 'name_en_auto', 'name_en_auto_source', 'name_en_auto_failed_source']);
        });
    }
};
