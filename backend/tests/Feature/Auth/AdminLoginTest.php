<?php

namespace Tests\Feature\Auth;

use App\Models\Admin;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AdminLoginTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_log_in_with_a_staff_cookie_without_issuing_a_personal_token(): void
    {
        $user = User::create([
            'first_name' => 'Admin',
            'last_name' => 'User',
            'phone' => '0999999999',
            'email' => 'admin@example.com',
            'password' => Hash::make('password123'),
            'address' => 'Damascus',
            'type' => 'admin',
        ]);

        Admin::create([
            'user_id' => $user->id,
        ]);

        $this->signInPortal($user)
            ->getJson('/api/admin/profile')
            ->assertOk()
            ->assertJsonPath('data.profile.email', 'admin@example.com');

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_staff_login_rejects_an_admin_without_an_actor_record(): void
    {
        User::create([
            'first_name' => 'Incomplete',
            'last_name' => 'Admin',
            'phone' => '0999999999',
            'email' => 'user@example.com',
            'password' => Hash::make('password123'),
            'address' => 'Damascus',
            'type' => 'admin',
        ]);

        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/staff/csrf-cookie')->assertNoContent();
        $this->withUnencryptedCookie('damascene_staff_session', $bootstrap->getCookie('damascene_staff_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie('XSRF-STAFF', false)->getValue());

        $this->postJson('/api/staff/login', [
            'email' => 'user@example.com',
            'password' => 'password123',
        ])
            ->assertStatus(403)
            ->assertJson([
                'message' => 'This actor account is not configured correctly.',
            ]);

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }
}
