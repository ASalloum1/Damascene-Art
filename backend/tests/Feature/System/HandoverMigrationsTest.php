<?php

namespace Tests\Feature\System;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/** The migrations of the hand-over (ADR 0064) can be taken back and run again: SQLite drops no column that an index still names. */
class HandoverMigrationsTest extends TestCase
{
    public function test_they_go_back_and_forth(): void
    {
        $previousConnection = DB::getDefaultConnection();
        config(['database.connections.handover_probe' => [...config('database.connections.sqlite'), 'database' => ':memory:']]);
        DB::purge('handover_probe');
        DB::setDefaultConnection('handover_probe');

        try {
            Artisan::call('migrate', ['--database' => 'handover_probe', '--force' => true]);
            $after = $this->schema();
            $migrations = array_map(fn (string $file) => require $file, glob(database_path('migrations/2026_12_27_00040[4-8]_*.php')));
            $this->assertCount(5, $migrations);

            foreach (array_reverse($migrations) as $migration) {
                $migration->down();
            }
            $this->assertFalse(Schema::hasColumn('stock_transfers', 'order_item_allocation_id'));
            $this->assertFalse(Schema::hasTable('order_item_allocation_events'));

            foreach ($migrations as $migration) {
                $migration->up();
            }
            $this->assertSame($after, $this->schema());
        } finally {
            DB::setDefaultConnection($previousConnection);
            DB::purge('handover_probe');
        }
    }

    /** @return array<string, string> */
    private function schema(): array
    {
        return DB::table('sqlite_master')->whereNotNull('sql')->whereIn('tbl_name', ['stock_transfers', 'order_item_allocations', 'order_item_allocation_events'])
            ->where('type', 'index')->orderBy('name')->pluck('sql', 'name')->all();
    }
}
