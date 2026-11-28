<?php

namespace Tests\Feature\Auth;

use App\Auth\PortalDatabaseSessionHandler;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class PortalSessionHandlerTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_late_save_cannot_recreate_a_revoked_session(): void
    {
        $user = User::factory()->create();
        DB::table('sessions')->insert([
            'id' => 'owned', 'user_id' => $user->id, 'scope' => 'customer', 'auth_version' => 1,
            'payload' => base64_encode('before'), 'last_activity' => time(), 'expires_at' => now()->addDay(),
        ]);
        $handler = new PortalDatabaseSessionHandler(DB::connection(), 'sessions', 'customer');
        $this->assertSame('before', $handler->read('owned'));
        DB::table('sessions')->where('id', 'owned')->delete();
        $this->assertFalse($handler->write('owned', 'late'));
        $this->assertDatabaseMissing('sessions', ['id' => 'owned']);
    }

    public function test_live_save_is_scoped_and_rechecks_account_version(): void
    {
        $user = User::factory()->create();
        DB::table('sessions')->insert([
            'id' => 'owned', 'user_id' => $user->id, 'scope' => 'customer', 'auth_version' => 1,
            'payload' => base64_encode('before'), 'last_activity' => time(), 'expires_at' => now()->addDay(),
        ]);
        $staff = new PortalDatabaseSessionHandler(DB::connection(), 'sessions', 'staff');
        $this->assertSame('', $staff->read('owned'));
        $this->assertFalse($staff->write('owned', 'wrong scope'));
        $staff->destroy('owned');
        $this->assertDatabaseHas('sessions', ['id' => 'owned', 'scope' => 'customer']);
        $customer = new PortalDatabaseSessionHandler(DB::connection(), 'sessions', 'customer');
        $this->assertSame('before', $customer->read('owned'));
        $this->assertTrue($customer->write('owned', 'after'));
        $user->forceFill(['session_version' => 2])->save();
        $this->assertFalse($customer->write('owned', 'stale'));
        $this->assertSame(base64_encode('after'), DB::table('sessions')->where('id', 'owned')->value('payload'));
    }

    public function test_expired_session_is_rejected_at_its_deadline(): void
    {
        $user = User::factory()->create();
        DB::table('sessions')->insert([
            'id' => 'owned', 'user_id' => $user->id, 'scope' => 'customer', 'auth_version' => 1,
            'payload' => base64_encode('before'), 'last_activity' => time(), 'expires_at' => now(),
        ]);
        $handler = new PortalDatabaseSessionHandler(DB::connection(), 'sessions', 'customer');
        $this->assertSame('', $handler->read('owned'));
        $this->assertFalse($handler->write('owned', 'stale'));
    }

    public function test_staff_cleanup_does_not_remove_a_long_lived_customer_session(): void
    {
        $user = User::factory()->create();
        DB::table('sessions')->insert([
            'id' => 'customer', 'user_id' => $user->id, 'scope' => 'customer', 'auth_version' => 1,
            'payload' => base64_encode('before'), 'last_activity' => now()->subDays(8)->timestamp,
            'expires_at' => now()->addDays(22),
        ]);
        $handler = new PortalDatabaseSessionHandler(DB::connection(), 'sessions', 'staff');
        $handler->gc(1);
        $this->assertDatabaseHas('sessions', ['id' => 'customer']);
    }

    public function test_absolute_deadline_cannot_be_extended_by_a_later_idle_deadline(): void
    {
        $user = User::factory()->create();
        DB::table('sessions')->insert([
            'id' => 'owned', 'user_id' => $user->id, 'scope' => 'staff', 'auth_version' => 1,
            'payload' => base64_encode('before'), 'last_activity' => time(),
            'expires_at' => now()->addDay(), 'absolute_expires_at' => now(),
        ]);
        $handler = new PortalDatabaseSessionHandler(DB::connection(), 'sessions', 'staff');
        $this->assertSame('', $handler->read('owned'));
    }

    public function test_active_status_alias_is_consistent_across_read_and_write(): void
    {
        $user = User::factory()->create(['status' => ' Enabled ']);
        DB::table('sessions')->insert([
            'id' => 'owned', 'user_id' => $user->id, 'scope' => 'customer', 'auth_version' => 1,
            'payload' => base64_encode('before'), 'last_activity' => time(), 'expires_at' => now()->addDay(),
        ]);
        $handler = new PortalDatabaseSessionHandler(DB::connection(), 'sessions', 'customer');
        $this->assertSame('before', $handler->read('owned'));
        $this->assertTrue($handler->write('owned', 'after'));
    }

    public function test_only_one_login_can_consume_the_same_guest_session(): void
    {
        DB::table('sessions')->insert([
            'id' => 'guest', 'scope' => 'customer', 'payload' => base64_encode('guest payload'), 'last_activity' => time(),
        ]);
        $first = new PortalDatabaseSessionHandler(DB::connection(), 'sessions', 'customer');
        $second = new PortalDatabaseSessionHandler(DB::connection(), 'sessions', 'customer');
        $first->read('guest');
        $second->read('guest');
        $first->expectGuestConsumption();
        $second->expectGuestConsumption();
        $this->assertTrue($first->destroy('guest'));
        $this->expectException(HttpException::class);
        $second->destroy('guest');
    }
}
