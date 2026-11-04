<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('users', 'type')) {
            return;
        }

        Schema::table('users', function (Blueprint $table) {
            $table->string('type')->nullable();
        });
    }

    public function down(): void
    {
        if (! Schema::hasColumn('users', 'type')) {
            return;
        }

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('type');
        });
    }
};
