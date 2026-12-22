<?php

namespace Tests\Feature\admins;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class BranchOpeningHoursMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_existing_physical_stores_receive_the_default_hours(): void
    {
        $migration = require database_path('migrations/2026_12_21_000365_add_branch_visit_fields_to_stores.php');
        $migration->down();
        foreach (['open', 'disabled'] as $status) {
            DB::table('stores')->insert(['kind' => 'physical', 'name' => $status, 'status' => $status]);
        }

        $migration->up();

        $stores = DB::table('stores')->get();
        $this->assertCount(4, $stores);
        foreach ($stores as $store) {
            $this->assertSame(
                $store->kind === 'physical' ? ['10:00', '22:00', '[5]'] : [null, null, null],
                [$store->opens, $store->closes, $store->off],
            );
        }
    }
}
