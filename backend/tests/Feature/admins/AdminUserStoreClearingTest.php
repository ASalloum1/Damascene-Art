<?php

namespace Tests\Feature\admins;

use App\Models\Store;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #243: «بدون متجر» and a cleared phone in Admin user and store management are saved,
 * while a field the request leaves out keeps its value.
 */
class AdminUserStoreClearingTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_clears_a_users_phone_and_store_and_omitted_fields_keep_their_values(): void
    {
        $admin = $this->createAdmin();
        [$manager, $storeManager, $store] = $this->createStoreManagerWithStore('branch@example.com', 'Clearing Branch');
        $this->signInPortal($admin);

        $this->putJson('/api/admin/users/'.$manager->id, [
            'first_name' => 'Store',
            'last_name' => 'Manager',
            'email' => 'branch@example.com',
            'phone' => '',
            'role' => 'store-manager',
            'status' => 'active',
            'store_id' => null,
        ])->assertOk()
            ->assertJsonPath('data.user.phone', null)
            ->assertJsonPath('data.user.store', null);

        $this->getJson('/api/admin/users/'.$manager->id)->assertOk()
            ->assertJsonPath('data.user.phone', null)
            ->assertJsonPath('data.user.store', null)
            ->assertJsonPath('data.user.address', 'Damascus');
        $this->assertNull($store->fresh()->store_manager_id);

        // A request without these keys changes nothing else.
        $this->putJson('/api/admin/users/'.$manager->id, ['first_name' => 'Renamed'])->assertOk()
            ->assertJsonPath('data.user.address', 'Damascus');
    }

    public function test_choosing_another_store_moves_the_manager_instead_of_keeping_both(): void
    {
        $admin = $this->createAdmin();
        [$manager, $storeManager, $first] = $this->createStoreManagerWithStore('branch@example.com', 'First Branch');
        [, , $second] = $this->createStoreManagerWithStore('other@example.com', 'Second Branch');
        $this->signInPortal($admin);

        $this->putJson('/api/admin/users/'.$manager->id, [
            'role' => 'store-manager',
            'store_id' => $second->id,
        ])->assertOk()->assertJsonPath('data.user.store.id', $second->id);

        $this->assertNull($first->fresh()->store_manager_id);
        $this->assertSame($storeManager->id, $second->fresh()->store_manager_id);
    }

    public function test_admin_clears_a_stores_phone_and_a_status_change_keeps_its_contact_details(): void
    {
        $admin = $this->createAdmin();
        [, $storeManager, $store] = $this->createStoreManagerWithStore('branch@example.com', 'Clearing Branch');
        $this->signInPortal($admin);

        $this->putJson('/api/admin/stores/'.$store->id, [
            'name' => 'Clearing Branch',
            'description' => null,
            'manager_id' => $storeManager->id,
            'email' => 'store@example.com',
            'phone' => '',
            'address' => 'Damascus',
            'status' => 'active',
        ])->assertOk()
            ->assertJsonPath('data.store.phone', null)
            ->assertJsonPath('data.store.description', null);

        $this->getJson('/api/admin/stores/'.$store->id)->assertOk()
            ->assertJsonPath('data.store.phone', null)
            ->assertJsonPath('data.store.email', 'store@example.com');

        // The status toggle sends only `status`; it must not wipe the other fields.
        $this->postJson('/api/admin/stores/'.$store->id.'/status', ['status' => 'disabled'])->assertOk();
        $fresh = Store::query()->findOrFail($store->id);
        $this->assertSame('store@example.com', $fresh->email);
        $this->assertSame('Damascus', $fresh->address);
        $this->assertNull($fresh->phone);
    }

    /**
     * #331: an edit that leaves fields out keeps them, and a cleared phone stays empty on
     * the next read of the store and of the list (the edit form reopens from these reads).
     */
    public function test_store_edit_keeps_fields_it_leaves_out_and_a_cleared_phone_stays_empty(): void
    {
        $admin = $this->createAdmin();
        [, $storeManager, $store] = $this->createStoreManagerWithStore('branch@example.com', 'Partial Branch');
        $this->signInPortal($admin);

        $this->putJson('/api/admin/stores/'.$store->id, ['phone' => null])->assertOk();
        $this->putJson('/api/admin/stores/'.$store->id, ['name' => 'Partial Branch Renamed'])->assertOk();

        $expected = [
            'name' => 'Partial Branch Renamed',
            'description' => 'Flagship handcrafted branch',
            'email' => 'store@example.com',
            'phone' => null,
            'address' => 'Damascus',
            'status' => 'active',
        ];
        $detail = $this->getJson('/api/admin/stores/'.$store->id)->assertOk()->json('data.store');
        $listed = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->firstWhere('id', $store->id);
        foreach ([$detail, $listed] as $read) {
            $this->assertSame($expected, array_intersect_key($read, $expected));
            $this->assertSame($storeManager->id, $read['manager']['store_manager_id']);
        }
    }
}
