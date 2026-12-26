<?php

namespace Tests\Feature\ApiDocs;

use App\Models\Admin;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * No account opens the API reference outside development.
 */
class ReferenceIsClosedToAdminsTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_signed_in_admin_is_refused_too(): void
    {
        $admin = User::factory()->create(['type' => 'admin']);
        Admin::query()->create(['user_id' => $admin->id]);

        $this->signInPortal($admin, 'password')->get('/docs/api')->assertNotFound();
        $this->get('/docs/api.json')->assertNotFound();
        $this->get('/_scramble/dev-tools/devtools.js')->assertForbidden();
    }
}
