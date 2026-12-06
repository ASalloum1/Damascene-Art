<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        foreach (['coupons', 'special_coupons'] as $tableName) {
            Schema::table($tableName, function (Blueprint $table): void {
                $table->dropForeign(['admin_id']);
            });

            Schema::table($tableName, function (Blueprint $table): void {
                $table->unsignedBigInteger('admin_id')->nullable()->change();
                $table->foreign('admin_id')->references('id')->on('admins')->nullOnDelete();
                $table->foreignId('created_by_user_id')->nullable()->after('admin_id')->constrained('users')->nullOnDelete();
            });

            $adminUserMap = DB::table('admins')->pluck('user_id', 'id');
            foreach ($adminUserMap as $adminId => $userId) {
                DB::table($tableName)
                    ->where('admin_id', $adminId)
                    ->whereNull('created_by_user_id')
                    ->update(['created_by_user_id' => $userId]);
            }
        }
    }

    public function down(): void
    {
        foreach (['coupons', 'special_coupons'] as $tableName) {
            Schema::table($tableName, function (Blueprint $table): void {
                $table->dropConstrainedForeignId('created_by_user_id');
                $table->dropForeign(['admin_id']);
            });

            Schema::table($tableName, function (Blueprint $table): void {
                $table->unsignedBigInteger('admin_id')->nullable(false)->change();
                $table->foreign('admin_id')->references('id')->on('admins')->cascadeOnDelete();
            });
        }
    }
};
