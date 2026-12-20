<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->double('lat')->nullable();
            $table->double('lng')->nullable();
            $table->string('name_en')->nullable();
            $table->text('address_en')->nullable();
            $table->text('description_en')->nullable();
            $table->string('opens', 5)->nullable();
            $table->string('closes', 5)->nullable();
            $table->json('off')->nullable();
        });

        DB::table('stores')->where('kind', 'physical')->update([
            'opens' => '10:00',
            'closes' => '22:00',
            'off' => '[5]',
        ]);
    }

    public function down(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->dropColumn(['lat', 'lng', 'opens', 'closes', 'off', 'name_en', 'address_en', 'description_en']);
        });
    }
};
