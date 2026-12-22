<?php

namespace Tests\Feature\customers;

use App\Models\Store;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class PublicBranchesTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_development_branches_have_pins_near_their_seeded_addresses(): void
    {
        Storage::fake('public');
        $this->seed();

        $branches = $this->getJson('/api/customers/branches')->assertOk()
            ->assertJsonCount(2, 'branches')->json('branches');
        $byAddress = array_column($branches, null, 'address');
        foreach (['Downtown Damascus' => [33.513, 36.298], 'Latakia Seaside Road' => [35.500, 35.778]] as $address => [$lat, $lng]) {
            $this->assertEqualsWithDelta($lat, $byAddress[$address]['lat'], 0.005);
            $this->assertEqualsWithDelta($lng, $byAddress[$address]['lng'], 0.005);
        }
    }

    public function test_open_now_uses_the_damascus_weekday_and_half_open_interval_on_a_utc_server(): void
    {
        $this->assertSame('UTC', date_default_timezone_get());
        $branch = Store::create(['name' => 'دمشق', 'status' => 'active', 'lat' => 33.5, 'lng' => 36.3]);

        // Thursday in Damascus, then Friday (weekly day off).
        foreach ([
            '2026-12-17 06:59:59' => false,
            '2026-12-17 07:00:00' => true,
            '2026-12-17 11:30:00' => true,
            '2026-12-17 18:59:59' => true,
            '2026-12-17 19:00:00' => false,
            '2026-12-18 11:30:00' => false,
        ] as $utc => $open) {
            $this->travelTo(Carbon::parse($utc, 'UTC'));
            $this->getJson('/api/customers/branches')->assertOk()->assertJsonPath('branches.0.open', $open);
        }

        $branch->update(['opens' => '00:00', 'closes' => '23:30']);
        // Thursday 21:01 UTC is Friday 00:01 in Damascus. One day later it is Saturday.
        $this->travelTo(Carbon::parse('2026-12-17 21:01 UTC'));
        $this->getJson('/api/customers/branches')->assertOk()->assertJsonPath('branches.0.open', false);
        $this->travelTo(Carbon::parse('2026-12-18 21:01 UTC'));
        $this->getJson('/api/customers/branches')->assertOk()->assertJsonPath('branches.0.open', true);
    }

    public function test_guests_see_only_located_active_branches_and_only_public_visit_details(): void
    {
        $this->travelTo(Carbon::parse('2026-12-19 20:00 UTC'));
        [, , $first] = $this->createStoreManagerWithStore();
        $this->createProduct($first, 'Private stock');
        $first->update([
            'status' => 'open', 'name' => 'السوق', 'address' => 'دمشق', 'description' => 'نحاس',
            'lat' => 33.512, 'lng' => 36.301, 'opens' => '09:30', 'closes' => '18:00', 'off' => [5, 6, 1],
            'name_en' => 'Souq', 'description_en' => 'Brass', 'landline' => '0112245001',
        ]);
        $second = Store::create([
            'name' => 'الساحل', 'status' => 'active', 'lat' => 0, 'lng' => 0,
            'opens' => '10:00', 'closes' => '22:00', 'off' => [],
        ]);

        Store::whereIn('system_key', ['online-store', 'central-warehouse'])->update(['lat' => 1, 'lng' => 2, 'status' => 'active']);
        foreach (['disabled', 'closed'] as $status) {
            Store::create(['name' => $status, 'status' => $status, 'lat' => 1, 'lng' => 2]);
        }
        Store::create(['name' => 'No location', 'status' => 'open']);

        $this->getJson('/api/customers/branches')->assertOk()->assertExactJson(['branches' => [
            [
                'id' => $first->id, 'name' => 'السوق', 'address' => 'دمشق', 'description' => 'نحاس',
                'english_name' => 'Souq', 'english_address' => '', 'english_description' => 'Brass',
                'phone' => '0111111111', 'landline' => '0112245001', 'lat' => 33.512, 'lng' => 36.301,
                'opens' => '09:30', 'closes' => '18:00', 'off' => [6, 1, 5], 'open' => false,
            ],
            [
                'id' => $second->id, 'name' => 'الساحل', 'address' => null, 'description' => null,
                'english_name' => '', 'english_address' => '', 'english_description' => '',
                'phone' => null, 'landline' => null, 'lat' => 0, 'lng' => 0,
                'opens' => '10:00', 'closes' => '22:00', 'off' => [], 'open' => false,
            ],
        ]]);

        $first->update(['status' => 'disabled']);
        $second->update(['lat' => null, 'lng' => null]);
        $this->getJson('/api/customers/branches')->assertOk()->assertExactJson(['branches' => []]);
    }
}
