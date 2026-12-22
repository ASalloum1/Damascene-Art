<?php

namespace Tests\Feature\System;

use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\TreasuryMovement;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\CreatesShippedOnlineOrders;
use Tests\TestCase;

class DailyLogRequestsSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use CreatesShippedOnlineOrders;
    use RefreshDatabase;

    public function test_requests_are_read_only_arrivals_with_the_current_stage_on_the_original_damascus_day(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 21:00:00 UTC'));
        [$customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $tray = $this->createProduct($branch, 'Copper Tray');
        $stock = StoreStockBalance::pluck('quantity', 'id');
        $treasury = TreasuryMovement::pluck('signed_amount', 'id');

        $this->signInPortal($customer);
        $custom = $this->postJson('/api/customers/special-orders', [
            'type' => 'custom', 'budget' => 320,
            'lines' => [
                ['product_id' => $tray->id, 'quantity' => 3, 'description' => 'Engrave the family name'],
                ['quantity' => 2, 'description' => 'Matching coasters'],
            ],
        ])->assertCreated()->json('data.special_order.id');
        $this->travelTo(CarbonImmutable::parse('2026-12-16 20:59:59 UTC'));
        $this->signInPortal($customer);
        $wholesale = $this->postJson('/api/customers/special-orders', [
            'type' => 'wholesale', 'organization' => ['name' => 'Jasmine', 'type' => 'hotel'],
            'contact' => ['phone' => '+963 944 123 456'], 'delivery' => ['city' => 'Damascus'],
            'lines' => [['product_id' => $tray->id, 'quantity' => 40]],
        ])->assertCreated()->json('data.special_order.id');

        $this->signInPortal($this->createAdmin());
        $day = '/api/admin/daily-log?date=2026-12-16';
        $entries = $this->getJson($day)->assertOk()
            ->assertJsonPath('data.movements', [])
            ->assertJsonCount(2, 'data.entries')
            ->assertJsonPath('data.entries.0.id', 'wholesale:'.$wholesale)
            ->assertJsonPath('data.entries.0.type', 'wholesale')
            ->assertJsonPath('data.entries.0.store_id', null)
            ->assertJsonPath('data.entries.0.reference', '#'.$wholesale)
            ->assertJsonPath('data.entries.0.status', 'new')
            ->assertJsonPath('data.entries.0.description', 'Jasmine')
            ->assertJsonPath('data.entries.0.lines', [['name' => 'Copper Tray', 'quantity' => 40]])
            ->assertJsonMissingPath('data.entries.0.amount')
            ->assertJsonPath('data.entries.1.id', 'custom:'.$custom)
            ->assertJsonPath('data.entries.1.type', 'custom')
            ->assertJsonPath('data.entries.1.reference', '#'.$custom)
            ->assertJsonPath('data.entries.1.status', 'new')
            ->assertJsonPath('data.entries.1.occurred_at', '2026-12-15T21:00:00+00:00')
            ->assertJsonPath('data.entries.1.lines', [
                ['name' => 'Copper Tray', 'quantity' => 3],
                ['name' => 'Matching coasters', 'quantity' => 2],
            ])
            ->assertJsonMissingPath('data.entries.1.amount')
            ->json('data.entries');
        $this->assertStringContainsString('Engrave the family name', (string) $entries[1]['description']);
        $this->getJson('/api/admin/daily-log?date=2026-12-15')->assertOk()->assertJsonPath('data.entries', []);
        $this->getJson('/api/admin/reports/financial?date=2026-12-16')->assertOk()
            ->assertJsonPath('data.sales_by_channel.online.sales_amount', '0.00')
            ->assertJsonPath('data.sales_by_channel.in_store.sales_amount', '0.00');
        $this->getJson("/api/admin/special-requests/{$custom}")->assertOk()
            ->assertJsonPath('data.request.status', 'new')->assertJsonPath('data.request.unread', true);

        // Only opening on the follow-up board changes the stage (ADR 0035).
        $this->travelTo(CarbonImmutable::parse('2026-12-16 21:00:00 UTC'));
        $this->patchJson("/api/admin/special-requests/{$custom}/read", ['read' => true])
            ->assertOk()->assertJsonPath('data.request.status', 'in_progress');
        $entries[1]['status'] = 'in_progress';
        $this->getJson($day)->assertOk()->assertJsonPath('data.entries', $entries);
        $this->getJson('/api/admin/daily-log?date=2026-12-17')->assertOk()->assertJsonPath('data.entries', []);
        $this->assertEquals($stock, StoreStockBalance::pluck('quantity', 'id'));
        $this->assertEquals($treasury, TreasuryMovement::pluck('signed_amount', 'id'));
    }

    public function test_even_requests_with_a_legacy_branch_link_are_private_to_the_combined_admin_log(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $onlineManager = $this->createRefusingOnlineManager();
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $warehouse = Store::where('system_key', 'central-warehouse')->firstOrFail();
        [, $customer] = $this->createCustomer();
        $legacy = SpecialOrder::create([
            'customer_id' => $customer->id, 'store_id' => $branch->id,
            'category' => 'Private brass set', 'status' => 'مغلق',
        ]);
        $wholesale = SpecialOrder::create([
            'customer_id' => $customer->id, 'type' => 'wholesale', 'organization_name' => 'Private hotel',
            'status' => 'processing', 'agreed_price' => 180,
        ]);
        $wholesale->lines()->create(['position' => 1, 'description' => 'Private lamps', 'quantity' => 30]);

        $this->signInPortal($this->createAdmin());
        $url = '/api/admin/daily-log?section=requests';
        $this->getJson($url)->assertOk()->assertJsonCount(2, 'data.entries')
            ->assertJsonFragment(['description' => 'Private brass set', 'status' => 'closed', 'store_id' => null])
            ->assertJsonFragment(['name' => 'Private lamps', 'quantity' => 30])
            ->assertJsonPath('data.movements', [])->assertJsonMissing(['amount' => '180.00']);
        foreach ([$branch, $online, $warehouse] as $site) {
            $this->getJson($url.'&store_id='.$site->id)->assertOk()
                ->assertJsonPath('data.entries', [])->assertJsonPath('data.movements', [])->assertDontSee('Private');
        }
        foreach ([[$manager, 'store-manager', $online], [$onlineManager, 'online-manager', $branch]] as [$user, $role, $other]) {
            $this->signInPortal($user);
            $this->getJson("/api/{$role}/daily-log?section=requests&store_id={$other->id}")->assertOk()
                ->assertJsonPath('data.entries', [])->assertJsonPath('data.movements', [])->assertDontSee('Private');
            foreach ([$url, "/api/admin/special-requests/{$legacy->id}", "/api/admin/special-requests/{$wholesale->id}"] as $path) {
                $this->getJson($path)->assertForbidden()->assertJsonMissingPath('data')->assertDontSee('Private');
            }
        }
    }
}
