<?php

namespace Tests\Feature\admins;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** #368 (owner 2026-12-21): a branch keeps an optional landline beside its phone, checked like the phone. */
class BranchLandlineTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_admin_saves_keeps_and_clears_a_branch_landline(): void
    {
        [, $manager] = $this->createStoreManagerWithStore();
        [, $other] = $this->createStoreManagerWithStore('other.manager@example.com');
        $this->signInPortal($this->createAdmin());

        $id = $this->postJson('/api/admin/stores', [
            'name' => 'فرع الميدان', 'manager_id' => $manager->id, 'status' => 'active',
            'phone' => '0944000222', 'landline' => '0112245001',
        ])->assertCreated()->assertJsonPath('data.store.landline', '0112245001')->json('data.store.id');
        $url = '/api/admin/stores/'.$id;

        $this->getJson($url)->assertOk()->assertJsonPath('data.store.landline', '0112245001');
        $listed = collect($this->getJson('/api/admin/stores')->assertOk()->json('data.stores'))->firstWhere('id', $id);
        $this->assertSame('0112245001', $listed['landline']);

        // A field left out keeps its value; null and "" clear it.
        $this->putJson($url, ['name' => 'فرع الميدان الجديد'])->assertOk()->assertJsonPath('data.store.landline', '0112245001');
        $this->putJson($url, ['landline' => ''])->assertOk()->assertJsonPath('data.store.landline', null);
        $this->putJson($url, ['landline' => '0112245009'])->assertOk()->assertJsonPath('data.store.landline', '0112245009');
        $this->putJson($url, ['landline' => null])->assertOk()->assertJsonPath('data.store.landline', null);

        // Without a landline, a new branch answers null.
        $this->postJson('/api/admin/stores', ['name' => 'فرع بلا أرضي', 'manager_id' => $other->id, 'status' => 'active'])
            ->assertCreated()->assertJsonPath('data.store.landline', null);
    }

    public function test_a_landline_longer_than_the_phone_limit_is_refused_on_create_and_update(): void
    {
        [, $manager, $store] = $this->createStoreManagerWithStore();
        $this->signInPortal($this->createAdmin());
        $this->putJson('/api/admin/stores/'.$store->id, ['landline' => '0112245001'])->assertOk();

        $this->putJson('/api/admin/stores/'.$store->id, ['landline' => str_repeat('1', 256)])
            ->assertUnprocessable()->assertJsonValidationErrors(['landline']);
        $this->postJson('/api/admin/stores', [
            'name' => 'Invalid', 'manager_id' => $manager->id, 'status' => 'active', 'landline' => ['0112245001'],
        ])->assertUnprocessable()->assertJsonValidationErrors(['landline']);

        $this->assertSame('0112245001', $store->fresh()->landline);
        $this->putJson('/api/admin/stores/'.$store->id, ['landline' => str_repeat('1', 255)])
            ->assertOk()->assertJsonPath('data.store.landline', str_repeat('1', 255));
    }
}
