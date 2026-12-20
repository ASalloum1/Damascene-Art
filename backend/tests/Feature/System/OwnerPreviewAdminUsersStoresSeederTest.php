<?php

namespace Tests\Feature\System;

use App\Models\Store;
use App\Models\User;
use Database\Seeders\E2EBranchSettlementReviewSeeder;
use Database\Seeders\E2ECategoriesSeeder;
use Database\Seeders\E2EDashboardSettlementSeeder;
use Database\Seeders\E2EExpensesVendorsSeeder;
use Database\Seeders\E2EOnlineInventorySeeder;
use Database\Seeders\E2EOnlineManagerSeeder;
use Database\Seeders\E2EOrderFulfillmentSeeder;
use Database\Seeders\E2EProductGallerySeeder;
use Database\Seeders\E2EProductRequestCategorySeeder;
use Database\Seeders\E2EProductRequestSeeder;
use Database\Seeders\OwnerPreviewAdminUsersStoresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Tests\TestCase;

/** The owner-preview users and stores seed on top of the Admin E2E stack's data, as the admin reads them through the API. */
class OwnerPreviewAdminUsersStoresSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_preview_users_and_branches_fill_every_state_the_admin_pages_show(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        $this->seed();
        // The same seeders, in the same order, as frontend/Admin-panel/scripts/e2e-stack.js.
        $this->seed([
            E2EOnlineInventorySeeder::class,
            E2EProductRequestSeeder::class,
            E2EProductGallerySeeder::class,
            E2EExpensesVendorsSeeder::class,
            E2EOrderFulfillmentSeeder::class,
            E2EOnlineManagerSeeder::class,
            E2EBranchSettlementReviewSeeder::class,
            E2EDashboardSettlementSeeder::class,
            E2ECategoriesSeeder::class,
            E2EProductRequestCategorySeeder::class,
        ]);
        $admin = User::query()->where('email', 'admin@example.com')->firstOrFail();
        $this->signInPortal($admin);
        $before = $this->counts($this->users());
        $storesBefore = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'));

        $this->artisan('db:seed', ['--class' => OwnerPreviewAdminUsersStoresSeeder::class])->assertSuccessful();

        $this->assertSame([], DB::select('PRAGMA foreign_key_check'));
        $users = $this->users();
        $after = $this->counts($users);
        $added = collect($after)->map(fn (int $count, string $key): int => $count - ($before[$key] ?? 0))->filter()->all();
        $this->assertEquals([
            'admin:active' => 1,
            'store-manager:active' => 5,
            'store-manager:disabled' => 1,
            'customers:active' => 11,
            'customers:disabled' => 3,
        ], $added);
        // Three pages at the page size of 10.
        $this->assertGreaterThan(20, $users->count());
        $this->assertLessThanOrEqual(30, $users->count());

        $byEmail = $users->keyBy('email');
        foreach (['sami.nassar@example.com', 'hadi.saleh@example.com'] as $email) {
            $this->assertSame('store-manager', $byEmail[$email]['role']);
            $this->assertNull($byEmail[$email]['store'], "{$email} should have no branch.");
        }
        $this->assertSame('disabled', $byEmail['hadi.saleh@example.com']['status']);
        $this->assertSame('فرع الصالحية', $byEmail['leila.halabi@example.com']['store']['name']);
        $this->assertArrayHasKey('a.very.long.customer.email.address.for.preview@example.com', $byEmail->all());
        $customers = $users->where('role', 'customers');
        $this->assertGreaterThanOrEqual(3, $customers->whereNull('phone')->count());
        $this->assertGreaterThanOrEqual(4, $customers->whereNotNull('last_active_at')->pluck('last_active_at')->unique()->count());

        $stores = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->keyBy('name');
        $this->assertCount($storesBefore->count() + 5, $stores);
        $online = Store::query()->where('system_key', 'online-store')->firstOrFail();
        $this->assertNotContains($online->id, $stores->pluck('id'));
        $this->assertNull($stores['فرع باب توما']['manager']);
        $this->assertSame('disabled', $stores['Old City Workshop']['status']);
        $this->assertSame('rana.mardini@example.com', $stores['Old City Workshop']['manager']['email']);
        $this->assertSame('karim.haddad@example.com', $stores['Hamidiyah Souk Branch']['manager']['email']);
        $this->assertNotNull($stores['Hamidiyah Souk Branch']['phone']);
        $this->assertNotNull($stores['Hamidiyah Souk Branch']['email']);
        $this->assertNotNull($stores['Hamidiyah Souk Branch']['address']);
        $this->assertGreaterThan(40, mb_strlen($stores->keys()->sortByDesc(fn (string $name): int => mb_strlen($name))->first()));
        // Only this month's completed order counts; last month's is left out.
        $this->assertSame(2, $stores['فرع الصالحية']['orders_count']);
        $this->assertEquals(130, $stores['فرع الصالحية']['monthly_revenue']);
        // The seeded branches keep their own figures.
        foreach ($storesBefore as $store) {
            $this->assertEquals($store['monthly_revenue'], $stores[$store['name']]['monthly_revenue']);
        }

        // A second run refuses before it writes anything.
        try {
            $this->seed(OwnerPreviewAdminUsersStoresSeeder::class);
            $this->fail('A second run should refuse.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('already exist', $exception->getMessage());
        }
        $this->assertEquals($after, $this->counts($this->users()));
        $this->assertCount($stores->count(), $this->getJson('/api/admin/stores')->assertOk()->json('data.stores'));
    }

    /** @return Collection<int, array<string, mixed>> */
    private function users(): Collection
    {
        return collect($this->getJson('/api/admin/users')->assertOk()->json('data.users'));
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $users
     * @return array<string, int>
     */
    private function counts(Collection $users): array
    {
        return $users->countBy(fn (array $user): string => $user['role'].':'.$user['status'])->sortKeys()->all();
    }
}
