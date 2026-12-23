<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** #392 (ADR 0057): Google's picture becomes the profile photo the first time that Google opens the account. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('google_opened_at')->nullable()->after('google_id');
            $table->text('google_picture')->nullable()->after('google_opened_at');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['google_opened_at', 'google_picture']);
        });
    }
};
