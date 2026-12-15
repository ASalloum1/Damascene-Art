<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('categories', function (Blueprint $table): void {
            $table->foreignId('store_id')->nullable()->change();
            $table->string('name_en', 100)->nullable()->after('name');
            $table->unsignedInteger('position')->default(0)->after('name_en');
            $table->boolean('is_active')->default(true)->after('position');
        });

        // Give existing rows deterministic positions in creation order.
        $ids = DB::table('categories')->orderBy('id')->pluck('id');
        foreach ($ids as $index => $id) {
            DB::table('categories')->where('id', $id)->update(['position' => $index + 1]);
        }
    }

    public function down(): void
    {
        if (DB::table('categories')->whereNull('store_id')->exists()) {
            throw new LogicException('Cannot restore required store_id on categories while catalog-wide categories exist.');
        }

        Schema::table('categories', function (Blueprint $table): void {
            $table->dropColumn(['name_en', 'position', 'is_active']);
            $table->foreignId('store_id')->nullable(false)->change();
        });
    }
};
