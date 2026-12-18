<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Customer E2E stack (#327): two Arabic categories without a staff English name, one with a
 * stored translation of its name and one without. The stack runs no queue worker and no model,
 * so the translation is written here, as the queued job would keep it. Both stay empty, so
 * customers see neither until tests/category-names.e2e.ts adds a product to each; they sit
 * after the saved order that tests/category-order.e2e.ts checks.
 */
class E2ECustomerCategoryNamesSeeder extends Seeder
{
    public const TRANSLATED = ['نحاسيات يدوية', 'Handmade Copperware'];

    public const UNTRANSLATED = 'فوانيس نحاسية';

    public function run(): void
    {
        // Written directly, so saving queues no translation job.
        $now = now();
        DB::table('categories')->updateOrInsert(['name' => self::TRANSLATED[0]], [
            'name_en' => null,
            'name_en_auto' => self::TRANSLATED[1],
            'name_en_auto_source' => self::TRANSLATED[0],
            'position' => 90,
            'is_active' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        DB::table('categories')->updateOrInsert(['name' => self::UNTRANSLATED], [
            'name_en' => null,
            'position' => 91,
            'is_active' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }
}
