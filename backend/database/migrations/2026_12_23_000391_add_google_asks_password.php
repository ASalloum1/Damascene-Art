<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * #391 (ADR 0057): true from the moment somebody takes the account back, for example with a new password, until that
 * password is typed after Google. Meanwhile Google opens the account only when it vouches for the address of today.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('google_asks_password')->default(false)->after('google_id');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('google_asks_password');
        });
    }
};
