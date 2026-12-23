<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/** #390 (ADR 0057): a customer can sign in with Google, and then the account needs no password. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('password')->nullable()->change();
        });
        Schema::table('users', function (Blueprint $table) {
            $table->string('google_id')->nullable()->unique()->after('password');
        });

        Schema::create('google_sign_in_attempts', function (Blueprint $table) {
            $table->id();
            $table->char('state_hash', 64)->unique();
            $table->char('browser_hash', 64);
            $table->string('nonce', 64);
            $table->text('code_verifier');
            $table->boolean('remember');
            $table->timestamp('answered_at')->nullable();
            $table->text('identity')->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('google_sign_in_attempts');
        // The column takes no empty password again. «نسيت كلمة المرور؟» still gives these customers one.
        DB::table('users')->whereNull('password')->update(['password' => Hash::make(Str::random(64))]);
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['google_id']);
            $table->dropColumn('google_id');
        });
        Schema::table('users', function (Blueprint $table) {
            $table->string('password')->nullable(false)->change();
        });
    }
};
