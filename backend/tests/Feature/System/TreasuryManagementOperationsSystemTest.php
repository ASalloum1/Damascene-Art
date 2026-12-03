<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\StoreManager;
use App\Models\SystemNotification;
use App\Models\TreasuryMovement;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

class TreasuryManagementOperationsSystemTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_can_spend_by_category_and_retries_do_not_post_twice(): void
    {
        $admin = $this->createAdmin('treasury-operations-spending-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-operations-spending-branch@example.com', 'Spending Branch');
        $this->recordManagementMovement($admin, 'management_opening', 1, '100.00');

        $payload = [
            'amount' => '10.00',
            'category' => 'other',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ];

        $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', $payload)->assertUnprocessable();
        $this->assertSame(1, TreasuryMovement::query()->count());

        $payload['note'] = 'Replacement key for machine oil';
        $created = $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', $payload)->assertCreated();
        $spendingId = $created->json('data.spending.id');
        $created->assertJsonPath('data.spending.category', 'other')
            ->assertJsonPath('data.spending.amount', '10.00')
            ->assertJsonPath('data.spending.management_balance_before', '100.00')
            ->assertJsonPath('data.spending.management_balance_after', '90.00')
            ->assertJsonPath('data.replayed', false);

        $movementCount = TreasuryMovement::query()->count();
        $retry = $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', $payload)->assertOk();
        $retry->assertJsonPath('data.spending.id', $spendingId)
            ->assertJsonPath('data.replayed', true);
        $this->assertSame($movementCount, TreasuryMovement::query()->count());

        $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [...$payload, 'note' => 'Different request'])->assertStatus(409);

        foreach ([['owner_draw', '90.00'], ['general_admin', '85.00']] as [$category, $expectedBalance]) {
            $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [
                'amount' => '5.00',
                'category' => $category,
                'expected_balance' => $expectedBalance,
                'idempotency_key' => (string) Str::uuid(),
            ])->assertCreated()->assertJsonPath('data.spending.note', null);
        }

        $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [
            'amount' => '5.00',
            'category' => 'salaries',
            'expected_balance' => '80.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()->assertJsonPath('data.spending.note', null);

        $management = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()
            ->assertJsonPath('data.management.balance', '75.00')
            ->assertJsonPath('data.spending_summary.by_category.other', '10.00')
            ->assertJsonPath('data.spending_summary.by_category.salaries', '5.00')
            ->assertJsonPath('data.spending_summary.by_category.owner_draw', '5.00')
            ->assertJsonPath('data.spending_summary.by_category.general_admin', '5.00')
            ->assertJsonPath('data.spending_summary.total', '25.00');
        $this->assertEqualsCanonicalizing(
            ['management_treasury_spending', 'management_treasury_spending', 'management_treasury_spending', 'management_treasury_spending'],
            collect($management->json('data.movements'))->pluck('type')->all(),
        );

        $this->assertSame(0, TreasuryMovement::query()->where('store_id', $branch->id)->count());
        $this->assertSame(5, TreasuryMovement::query()->where('management_treasury_id', 1)->count());
        $this->assertSame(0, SystemNotification::query()->count());
        $this->signInPortal($admin)->postJson('/api/admin/treasury/spending', [
            'amount' => '75.01',
            'category' => 'salaries',
            'expected_balance' => '75.00',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertUnprocessable();
        $this->assertSame('75.00', $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->json('data.management.balance'));
    }

    public function test_direct_deposit_requires_a_note_and_retries_do_not_post_twice(): void
    {
        $admin = $this->createAdmin('treasury-operations-deposit-admin@example.com');
        $this->recordManagementMovement($admin, 'management_opening', 1, '100.00');

        $depositPayload = [
            'amount' => '10.00',
            'expected_balance' => '100.00',
            'idempotency_key' => (string) Str::uuid(),
        ];
        $this->signInPortal($admin)->postJson('/api/admin/treasury/deposits', $depositPayload)->assertUnprocessable();
        $depositPayload['note'] = 'Cash returned to management';
        $deposit = $this->signInPortal($admin)->postJson('/api/admin/treasury/deposits', $depositPayload)->assertCreated()
            ->assertJsonPath('data.deposit.amount', '10.00')
            ->assertJsonPath('data.deposit.management_balance_after', '110.00');
        $depositId = $deposit->json('data.deposit.id');
        $depositMovementCount = TreasuryMovement::query()->count();
        $this->signInPortal($admin)->postJson('/api/admin/treasury/deposits', $depositPayload)->assertOk()
            ->assertJsonPath('data.deposit.id', $depositId)
            ->assertJsonPath('data.replayed', true);
        $this->assertSame($depositMovementCount, TreasuryMovement::query()->count());
        $this->signInPortal($admin)->postJson('/api/admin/treasury/deposits', [...$depositPayload, 'note' => 'Changed note'])->assertStatus(409);

        $management = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk()
            ->assertJsonPath('data.management.balance', '110.00');
        $this->assertSame('management_treasury_deposit', $management->json('data.movements.0.type'));
        $this->assertSame(2, TreasuryMovement::query()->where('management_treasury_id', 1)->count());
        $this->assertSame(0, SystemNotification::query()->count());
    }

    public function test_store_funding_is_atomic_notified_and_visible_to_store_manager(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(12, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-operations-funding-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-operations-funding-branch@example.com', 'Funded Branch');
        $this->recordManagementMovement($admin, 'management_opening', 1, '100.00');
        $this->recordStoreMovement($branch, $branchManager, 'opening_balance', 1, '20.00');

        $fundingPayload = [
            'store_id' => $branch->id,
            'amount' => '25.00',
            'management_expected_balance' => '100.00',
            'store_expected_balance' => '20.00',
            'idempotency_key' => (string) Str::uuid(),
        ];
        $funding = $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', $fundingPayload)->assertCreated();
        $fundingId = $funding->json('data.funding.id');
        $funding->assertJsonPath('data.funding.management_balance_after', '75.00')
            ->assertJsonPath('data.funding.store_balance_after', '45.00')
            ->assertJsonPath('data.funding.destination_store.id', $branch->id);
        $management = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk();
        $this->assertContains('site_cash_funding', collect($management->json('data.movements'))->pluck('type')->all());

        $siteStatement = $this->signInPortal($branchManager)->getJson('/api/store-manager/treasury?date=2026-12-03')->assertOk();
        $siteStatement->assertJsonPath('data.calculated_balance', '45.00')
            ->assertJsonPath('data.management_movements.0.type', 'site_cash_funding')
            ->assertJsonPath('data.management_movements.0.signed_amount', '25.00')
            ->assertJsonPath('data.management_movements.0.reference', $funding->json('data.funding.reference'))
            ->assertJsonPath('data.management_movements.0.recorded_by', 'Admin User');

        $this->assertDatabaseHas('treasury_movements', [
            'store_id' => null,
            'management_treasury_id' => 1,
            'movement_type' => 'management_treasury_site_funding',
            'source_type' => 'site_cash_funding',
            'source_id' => $fundingId,
            'signed_amount' => '-25.00',
        ]);
        $this->assertDatabaseHas('treasury_movements', [
            'store_id' => $branch->id,
            'management_treasury_id' => null,
            'movement_type' => 'site_cash_funding',
            'source_type' => 'site_cash_funding',
            'source_id' => $fundingId,
            'signed_amount' => '25.00',
        ]);
        $notification = SystemNotification::query()->where('audience', 'store-manager')->firstOrFail();
        $this->assertSame($branch->id, $notification->store_id);
        $this->assertSame('تحويل عهدة من خزينة الإدارة', $notification->title);
        $this->assertStringContainsString('/store/?page=financial-reports', $notification->link);
        $this->assertStringContainsString('25.00', $notification->description);

        $movementCount = TreasuryMovement::query()->count();
        $notificationCount = SystemNotification::query()->count();
        $retry = $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', $fundingPayload)->assertOk();
        $retry->assertJsonPath('data.funding.id', $fundingId)->assertJsonPath('data.replayed', true);
        $this->assertSame($movementCount, TreasuryMovement::query()->count());
        $this->assertSame($notificationCount, SystemNotification::query()->count());

        $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [...$fundingPayload, 'amount' => '24.00'])->assertStatus(409);
        $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [
            ...$fundingPayload,
            'amount' => '5.00',
            'idempotency_key' => (string) Str::uuid(),
            'management_expected_balance' => '75.00',
            'store_expected_balance' => '20.00',
        ])->assertStatus(409);
        $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [
            ...$fundingPayload,
            'amount' => '86.00',
            'idempotency_key' => (string) Str::uuid(),
            'management_expected_balance' => '75.00',
            'store_expected_balance' => '45.00',
        ])->assertUnprocessable();

        $this->assertSame(2, TreasuryMovement::query()->where('store_id', $branch->id)->count());
        $this->assertSame(2, TreasuryMovement::query()->where('management_treasury_id', 1)->count());
    }

    public function test_only_admin_can_access_management_operation_endpoints(): void
    {
        $admin = $this->createAdmin('treasury-operations-auth-admin@example.com');
        [$branchManager, , $branch] = $this->createStoreManagerWithStore('treasury-operations-auth-branch@example.com', 'Auth Branch');
        $online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $onlineManager = $this->createOnlineManager($online);

        $payloads = [
            '/api/admin/treasury/spending' => ['amount' => '1.00', 'category' => 'salaries', 'expected_balance' => '0.00', 'idempotency_key' => (string) Str::uuid()],
            '/api/admin/treasury/deposits' => ['amount' => '1.00', 'expected_balance' => '0.00', 'note' => 'Opening cash', 'idempotency_key' => (string) Str::uuid()],
            '/api/admin/treasury/funding' => ['store_id' => $branch->id, 'amount' => '1.00', 'management_expected_balance' => '0.00', 'store_expected_balance' => '0.00', 'idempotency_key' => (string) Str::uuid()],
        ];

        $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk();
        foreach ($payloads as $path => $payload) {
            foreach ([$branchManager, $onlineManager] as $unauthorizedActor) {
                $this->signInPortal($unauthorizedActor)->postJson($path, $payload)->assertForbidden();
            }
        }
    }

    public function test_online_cod_funding_is_visible_to_its_manager_and_notified_to_online_audience(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3)->setTime(14, 0)->setTimezone('Asia/Damascus'));
        $admin = $this->createAdmin('treasury-operations-online-admin@example.com');
        $onlineStore = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $onlineManager = $this->createOnlineManager($onlineStore);
        $this->recordManagementMovement($admin, 'management_opening', 1, '30.00');
        $this->recordStoreMovement($onlineStore, $onlineManager, 'opening_balance', 1, '5.00');

        $funding = $this->signInPortal($admin)->postJson('/api/admin/treasury/funding', [
            'store_id' => $onlineStore->id,
            'amount' => '10.00',
            'management_expected_balance' => '30.00',
            'store_expected_balance' => '5.00',
            'note' => 'COD change float',
            'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated()
            ->assertJsonPath('data.funding.management_balance_after', '20.00')
            ->assertJsonPath('data.funding.store_balance_after', '15.00');

        $statement = $this->signInPortal($onlineManager)->getJson('/api/online-manager/treasury?date=2026-12-03')->assertOk();
        $statement->assertJsonPath('data.calculated_balance', '15.00')
            ->assertJsonPath('data.management_movements.0.type', 'site_cash_funding')
            ->assertJsonPath('data.management_movements.0.reference', $funding->json('data.funding.reference'))
            ->assertJsonPath('data.management_movements.0.signed_amount', '10.00')
            ->assertJsonPath('data.management_movements.0.note', 'COD change float');

        $notification = SystemNotification::query()->where('audience', 'online-manager')->firstOrFail();
        $this->assertNull($notification->store_id);
        $this->assertSame('تحويل عهدة من خزينة الإدارة', $notification->title);
        $this->assertStringContainsString($onlineStore->name, $notification->description);
    }

    public function test_admin_management_lists_only_active_cash_selling_sites(): void
    {
        $admin = $this->createAdmin('treasury-operations-sites-admin@example.com');
        [, , $legacyOpenBranch] = $this->createStoreManagerWithStore('treasury-cash-site-one@example.com', 'Branch One');
        $legacyOpenBranch->forceFill(['status' => 'open'])->save();
        $this->createStoreManagerWithStore('treasury-cash-site-two@example.com', 'Branch Two');
        $this->createStoreManagerWithStore('treasury-cash-site-three@example.com', 'Branch Three');
        $warehouse = Store::query()->where('system_key', 'central-warehouse')->firstOrFail();

        $response = $this->signInPortal($admin)->getJson('/api/admin/treasury/management')->assertOk();
        $sites = collect($response->json('data.sites'));

        $this->assertCount(4, $sites);
        $this->assertEqualsCanonicalizing(['online', 'physical', 'physical', 'physical'], $sites->pluck('store.kind')->all());
        $this->assertTrue($sites->contains(fn (array $site): bool => $site['store']['id'] === $legacyOpenBranch->id));
        $this->assertFalse($sites->contains(fn (array $site): bool => $site['store']['id'] === $warehouse->id));
    }

    private function createOnlineManager(Store $onlineStore): User
    {
        $user = User::query()->create([
            'first_name' => 'Online',
            'last_name' => 'Manager',
            'phone' => '0999000199',
            'email' => 'treasury-operations-online-manager@example.com',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'online-manager',
            'status' => 'active',
        ]);
        $manager = StoreManager::query()->create(['user_id' => $user->id, 'status' => 'active']);
        $onlineStore->forceFill(['store_manager_id' => $manager->id])->save();

        return $user;
    }

    private function recordManagementMovement(User $actor, string $type, int $sourceId, string $amount): void
    {
        TreasuryMovement::query()->create([
            'management_treasury_id' => 1,
            'movement_type' => $type,
            'source_type' => 'treasury_management_test',
            'source_id' => $sourceId,
            'signed_amount' => $amount,
            'recorded_by_user_id' => $actor->id,
            'posted_at' => now(),
        ]);
    }

    private function recordStoreMovement(Store $store, User $actor, string $type, int $sourceId, string $amount): void
    {
        TreasuryMovement::query()->create([
            'store_id' => $store->id,
            'movement_type' => $type,
            'source_type' => 'treasury_management_test',
            'source_id' => $sourceId,
            'signed_amount' => $amount,
            'recorded_by_user_id' => $actor->id,
            'posted_at' => now(),
        ]);
    }
}
