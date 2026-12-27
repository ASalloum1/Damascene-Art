<?php

namespace Tests\Feature\admins;

use App\Models\StockTransfer;
use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/** What the users page says before an account is stopped (#404), and that the stop then does exactly this. */
class AccountDisableImpactTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_a_branch_manager_loses_every_session_and_phone_and_the_work_stays_at_the_branch(): void
    {
        [$manager] = $this->createStoreManagerWithStore('north@example.com', 'فرع الشمال');
        [$other] = $this->createStoreManagerWithStore('south@example.com', 'فرع الجنوب');
        $branch = $manager->storeManager->store;
        $this->openSession($manager, 'desk');
        $this->openSession($manager, 'home');
        $this->openSession($manager, 'old', expired: true);
        $this->openSession($other, 'theirs');
        $this->phone($manager, $branch);
        $transfer = StockTransfer::query()->create([
            'from_store_id' => $branch->id, 'to_store_id' => $other->storeManager->store->id, 'product_name' => 'صينية', 'quantity' => 2, 'status' => 'awaiting_sender',
        ]);

        $this->signInPortal($this->createAdmin());
        $address = "/api/admin/users/{$manager->id}/disable-impact";
        $this->getJson($address)->assertOk()
            ->assertJsonPath('data.impact.open_sessions', 2)
            ->assertJsonPath('data.impact.paired_phones', 1)
            ->assertJsonPath('data.impact.waiting.outgoing_transfers_awaiting_dispatch', 1)
            ->assertJsonPath('data.impact.waiting.orders_awaiting_handoff', 0);
        $this->assertSame(3, DB::table('sessions')->where('user_id', $manager->id)->count(), 'asking changes nothing');

        $this->postJson("/api/admin/users/{$manager->id}/status", ['status' => 'disabled'])->assertOk()
            ->assertJsonPath('data.user.store.id', $branch->id);
        $this->assertDatabaseMissing('sessions', ['user_id' => $manager->id]);
        $this->assertDatabaseHas('sessions', ['user_id' => $other->id]);
        $this->assertDatabaseCount('pos_phone_devices', 0);
        $this->assertSame('awaiting_sender', $transfer->fresh()->status);
        $this->assertSame($manager->storeManager->id, $branch->fresh()->store_manager_id);

        // Nothing of it comes back with the account.
        $this->postJson("/api/admin/users/{$manager->id}/status", ['status' => 'active'])->assertOk();
        $this->getJson($address)->assertOk()->assertJsonPath('data.impact.open_sessions', 0)->assertJsonPath('data.impact.paired_phones', 0);
    }

    public function test_a_new_password_and_another_role_end_the_same_sessions(): void
    {
        [$first] = $this->createStoreManagerWithStore('first@example.com', 'فرع الشمال');
        [$second] = $this->createStoreManagerWithStore('second@example.com', 'فرع الجنوب');
        foreach ([$first, $second] as $manager) {
            $this->openSession($manager, 'desk');
            $this->phone($manager, $manager->storeManager->store);
        }
        $this->signInPortal($this->createAdmin());

        $this->postJson("/api/admin/users/{$first->id}/reset-password", ['password' => 'new-password-1', 'password_confirmation' => 'new-password-1'])->assertOk();
        $this->assertDatabaseMissing('sessions', ['user_id' => $first->id]);
        $this->assertDatabaseMissing('pos_phone_devices', ['user_id' => $first->id]);
        $this->assertDatabaseHas('sessions', ['user_id' => $second->id]);

        $this->putJson("/api/admin/users/{$second->id}", ['role' => 'admin'])->assertOk()->assertJsonPath('data.user.store', null);
        $this->assertDatabaseMissing('sessions', ['user_id' => $second->id]);
        $this->assertDatabaseMissing('pos_phone_devices', ['user_id' => $second->id]);
    }

    public function test_only_a_manager_with_a_store_has_waiting_work(): void
    {
        $admin = $this->createAdmin();
        [$customer] = $this->createCustomer('buyer@example.com');
        [$manager] = $this->createStoreManagerWithStore('north@example.com', 'فرع الشمال');
        $manager->storeManager->store->forceFill(['store_manager_id' => null])->save();
        $this->signInPortal($admin);

        foreach ([$customer, $manager] as $user) {
            $this->getJson("/api/admin/users/{$user->id}/disable-impact")->assertOk()->assertExactJson([
                'message' => 'Impact retrieved successfully.',
                'data' => ['impact' => ['open_sessions' => 0, 'paired_phones' => 0, 'waiting' => null]],
            ]);
        }
        $this->getJson('/api/admin/users/999999/disable-impact')->assertNotFound();

        $this->signInPortal($manager);
        $this->getJson("/api/admin/users/{$customer->id}/disable-impact")->assertForbidden();
    }

    private function openSession(User $user, string $id, bool $expired = false): void
    {
        DB::table('sessions')->insert([
            'id' => $id.$user->id, 'user_id' => $user->id, 'scope' => 'staff', 'auth_version' => $user->session_version, 'payload' => '', 'last_activity' => time(),
            'expires_at' => $expired ? now()->subMinute() : now()->addHour(),
        ]);
    }

    private function phone(User $user, Store $branch): void
    {
        $token = $user->createToken('paired-phone', ['pos:scan']);
        DB::table('pos_phone_devices')->insert([
            'store_id' => $branch->id, 'user_id' => $user->id, 'token_id' => $token->accessToken->id, 'label' => 'هاتف', 'expires_at' => now()->addHour(),
        ]);
    }
}
