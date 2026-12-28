<?php

namespace Tests\Feature\System;

use App\Models\BranchSettlement;
use App\Models\Store;
use App\Models\StoreManager;
use App\Models\TreasuryMovement;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class DailyLogExpensesSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_a_correction_replaces_the_expense_on_its_payment_day_without_counting_vendor_or_treasury_rows(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-15 21:00:00 UTC'));
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $admin = $this->createAdmin();
        $this->signInPortal($manager);
        $id = $this->postJson('/api/store-manager/expenses', [
            'request_key' => (string) Str::uuid(), 'description' => 'Packaging',
            'category' => 'misc', 'amount' => '12.50',
        ])->assertCreated()->json('data.expense.id');
        $invoice = $this->postJson('/api/store-manager/vendor-invoices', [
            'request_key' => (string) Str::uuid(), 'vendor_name' => 'Cedar', 'total_amount' => '45.00',
        ])->assertCreated()->json('data.invoice.id');
        $this->postJson("/api/store-manager/vendor-invoices/{$invoice}/payments", [
            'request_key' => (string) Str::uuid(), 'amount' => '30.00',
        ])->assertCreated();

        $entry = $this->getJson('/api/store-manager/daily-log')->assertOk()
            ->assertJsonPath('data.date', '2026-12-16')->assertJsonCount(1, 'data.entries')
            ->assertJsonPath('data.entries.0.id', "expense:$id")
            ->assertJsonPath('data.entries.0.type', 'expense')
            ->assertJsonPath('data.entries.0.store_id', $branch->id)
            ->assertJsonPath('data.entries.0.occurred_at', '2026-12-15T21:00:00+00:00')
            ->assertJsonPath('data.entries.0.reference', sprintf('M-%06d', $id))
            ->assertJsonPath('data.entries.0.description', 'Packaging')
            ->assertJsonPath('data.entries.0.category', 'misc')
            ->assertJsonPath('data.entries.0.amount', '12.50')
            ->assertJsonPath('data.entries.0.actor', 'Store Manager')->json('data.entries.0');

        $this->travelTo(CarbonImmutable::parse('2026-12-16 21:00:00 UTC'));
        $correction = ['description' => 'Wrapping paper', 'category' => 'supplies', 'amount' => '10.00'];
        $this->signInPortal($admin)->patchJson("/api/admin/expenses-vendors/expenses/{$id}/correction",
            $correction + ['reason' => 'Verified receipt']
        )->assertOk();
        $movements = TreasuryMovement::pluck('signed_amount', 'id');
        $this->getJson('/api/admin/daily-log')->assertOk()->assertJsonPath('data.entries', []);
        $this->getJson('/api/admin/daily-log?date=2026-12-16')->assertOk()
            ->assertJsonPath('data.entries', [array_replace($entry, $correction)]);
        $this->signInPortal($manager)->getJson('/api/store-manager/daily-log?date=2026-12-16')->assertOk()
            ->assertJsonPath('data.entries', [array_replace($entry, $correction)]);
        $this->getJson('/api/store-manager/reports/financial?from=2026-12-16&to=2026-12-16')->assertOk()
            ->assertJsonPath('data.expenses.expense_total', '10.00')
            ->assertJsonPath('data.expenses.vendor_payment_total', '30.00');
        $this->assertEquals($movements, TreasuryMovement::pluck('signed_amount', 'id'));
    }

    public function test_expenses_are_scoped_to_the_manager_or_selected_site_and_exclude_settlements(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-16 20:59:59 UTC'));
        [$first, , $branch] = $this->createStoreManagerWithStore();
        [$second, , $coast] = $this->createStoreManagerWithStore('coast@example.com', 'Coast');
        $manager = User::create([
            'first_name' => 'Online', 'last_name' => 'Manager', 'email' => 'online@example.com',
            'type' => 'online-manager', 'status' => 'active', 'password' => 'password123',
        ]);
        $online = Store::where('system_key', 'online-store')->firstOrFail();
        $online->store_manager_id = StoreManager::create(['user_id' => $manager->id, 'status' => 'active'])->id;
        $online->save();
        $sites = [
            [$first, $branch, 'store-manager', 'Paper', '10.05'],
            [$second, $coast, 'store-manager', 'Ink', '0.10'],
            [$manager, $online, 'online-manager', 'Tape', '0.20'],
        ];
        foreach ($sites as [$actor, $site, $role, $description, $amount]) {
            $this->signInPortal($actor)->postJson("/api/$role/expenses", [
                'request_key' => (string) Str::uuid(), 'description' => $description,
                'category' => 'supplies', 'amount' => $amount,
            ])->assertCreated()->assertJsonPath('data.expense.store.id', $site->id);
        }
        $settlement = BranchSettlement::create([
            'online_store_id' => $online->id, 'branch_store_id' => $branch->id,
            'sent_amount' => '15.00', 'sent_by_user_id' => $manager->id, 'sent_at' => now(),
            'idempotency_key' => (string) Str::uuid(), 'request_fingerprint' => str_repeat('b', 64),
        ]);
        TreasuryMovement::create([
            'store_id' => $online->id, 'movement_type' => 'branch_settlement_sent',
            'source_type' => 'branch_settlement', 'source_id' => $settlement->id,
            'signed_amount' => '-15.00', 'recorded_by_user_id' => $manager->id, 'posted_at' => now(),
        ]);

        $admin = $this->createAdmin();
        $all = $this->signInPortal($admin)->getJson('/api/admin/daily-log')->assertOk()
            ->assertJsonCount(3, 'data.entries')->json('data.entries');
        $this->getJson('/api/admin/daily-log')->assertOk()->assertJsonPath('data.totals', [
            'sales' => ['in' => '0.00', 'out' => '0.00', 'kinds' => []],
            'expenses' => ['out' => '10.35', 'kinds' => [['type' => 'supplies', 'amount' => '10.35']]],
        ]);
        $warehouse = Store::where('system_key', 'central-warehouse')->firstOrFail();
        $this->getJson('/api/admin/daily-log?store_id='.$warehouse->id)->assertOk()->assertJsonPath('data.entries', [])
            ->assertJsonPath('data.totals.expenses.out', '0.00');
        $this->getJson('/api/admin/daily-log?date=2026-12-17')->assertOk()->assertJsonPath('data.entries', []);
        foreach ($sites as [$actor, $site, $role, $description, $amount]) {
            $entry = collect($all)->sole('store_id', $site->id);
            $this->assertSame($description, $entry['description']);
            $this->assertSame($amount, $entry['amount']);
            $this->signInPortal($admin)->getJson('/api/admin/daily-log?store_id='.$site->id)
                ->assertOk()->assertJsonPath('data.entries', [$entry]);
            $foreign = $site === $branch ? $online : $branch;
            $this->signInPortal($actor)->getJson("/api/$role/daily-log?section=expenses&store_id=".$foreign->id)
                ->assertOk()->assertJsonPath('data.entries', [$entry])->assertJsonPath('data.totals.expenses.out', $amount);
        }
    }
}
