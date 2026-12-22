<?php

namespace Tests\Feature\System;

use App\Models\OrderRefusal;
use App\Models\Store;
use App\Services\online\RefusedParcelService;
use Database\Seeders\E2EOnlineInventorySeeder;
use Database\Seeders\E2EOnlineManagerSeeder;
use Database\Seeders\E2ERefusedParcelsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** The refused-parcel E2E fixtures (#302) come from checkout, «شحن», «رفض» and receipt. */
class E2ERefusedParcelsSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_seeds_a_parcel_awaiting_each_location_and_one_already_inspected(): void
    {
        $this->seed();
        $this->seed([E2EOnlineInventorySeeder::class, E2EOnlineManagerSeeder::class, E2ERefusedParcelsSeeder::class]);

        $this->assertSame([], DB::select('PRAGMA foreign_key_check'));
        $online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $branch = Store::query()->where('name', 'Damascene Art Downtown')->firstOrFail();
        $parcels = collect(app(RefusedParcelService::class)->parcels($online, onlyOwn: false))
            ->keyBy(fn (array $parcel): string => $parcel['units'][0]['product_name']);

        $this->assertEqualsCanonicalizing(array_keys(E2ERefusedParcelsSeeder::PRODUCTS), $parcels->keys()->all());
        $awaitingOnline = $parcels['Online Parcel Vase'];
        $this->assertSame([$online->id, true, null, 3], [$awaitingOnline['destination']['store_id'], $awaitingOnline['can_receive'], $awaitingOnline['received_at'], count($awaitingOnline['units'])]);
        $awaitingBranch = $parcels['Branch Parcel Bowl'];
        $this->assertSame([$branch->id, false, null, 2], [$awaitingBranch['destination']['store_id'], $awaitingBranch['can_receive'], $awaitingBranch['received_at'], count($awaitingBranch['units'])]);
        $inspected = $parcels['Inspected Parcel Plate'];
        $this->assertNotNull($inspected['received_at']);
        $this->assertSame(['intact', 'damaged'], array_column($inspected['units'], 'condition'));
        $this->assertSame('online.manager@example.com', DB::table('users')->where('id', $inspected['received_by']['id'])->value('email'));
        $this->assertSame(['defect'], OrderRefusal::query()->pluck('reason')->unique()->values()->all());
        $this->assertSame(['refused'], OrderRefusal::query()->with('cart')->get()->pluck('cart.status')->unique()->values()->all());
    }
}
