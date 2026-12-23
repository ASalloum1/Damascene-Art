<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * #391 (ADR 0057): the address that the linked Google account named without Google vouching for it, or null.
 * It can be somebody else's today, so a password that comes from the address's inbox ends such a link.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('google_unvouched_email')->nullable()->after('google_id');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('google_unvouched_email');
        });
    }
};
