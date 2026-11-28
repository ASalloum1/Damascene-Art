<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PortalSessionSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_portal_metadata_can_be_saved_without_exposing_user_epoch(): void
    {
        $user = User::factory()->create();
        $this->assertSame(1, $user->fresh()->session_version);
        $this->assertArrayNotHasKey('session_version', $user->fresh()->toArray());

        DB::table('sessions')->insert([
            'id' => 'portal-session', 'user_id' => $user->id, 'payload' => '', 'last_activity' => time(),
            'scope' => 'customer', 'auth_version' => 1, 'remembered' => true,
            'expires_at' => now()->addDay(), 'absolute_expires_at' => null,
            'cookie_expires_at' => now()->addDay(),
        ]);
        $this->assertDatabaseHas('sessions', ['id' => 'portal-session', 'scope' => 'customer', 'auth_version' => 1]);
    }
}
