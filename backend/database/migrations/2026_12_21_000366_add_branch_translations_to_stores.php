<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            foreach (['name', 'address', 'description'] as $field) {
                $table->text($field.'_en_auto')->nullable();
                $table->text($field.'_en_auto_source')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            foreach (['name', 'address', 'description'] as $field) {
                $table->dropColumn([$field.'_en_auto', $field.'_en_auto_source']);
            }
        });
    }
};
