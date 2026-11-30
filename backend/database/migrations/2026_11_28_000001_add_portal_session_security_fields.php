<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->unsignedBigInteger('session_version')->default(1);
        });

        Schema::table('sessions', function (Blueprint $table): void {
            $table->string('scope')->nullable();
            $table->unsignedBigInteger('auth_version')->nullable();
            $table->boolean('remembered')->nullable();
            $table->timestamp('expires_at')->nullable()->index();
            $table->timestamp('absolute_expires_at')->nullable();
            $table->timestamp('cookie_expires_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('sessions', function (Blueprint $table): void {
            $table->dropIndex(['expires_at']);
            $table->dropColumn(['scope', 'auth_version', 'remembered', 'expires_at', 'absolute_expires_at', 'cookie_expires_at']);
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('session_version');
        });
    }
};
