<?php

namespace Tests\Feature\Auth;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PortalContractTest extends TestCase
{
    use RefreshDatabase;

    public function test_each_portal_has_a_separate_csrf_bootstrap(): void
    {
        $customer = $this->withHeader('Origin', 'http://localhost')->get('/sanctum/customers/csrf-cookie')->assertNoContent();
        $customer->assertCookie('damascene_customer_session')->assertCookie('XSRF-CUSTOMER');
        $customer->assertCookieMissing('damascene_staff_session')->assertCookieMissing('XSRF-STAFF');
        $staff = $this->withHeader('Origin', 'http://localhost')->get('/sanctum/staff/csrf-cookie')->assertNoContent();
        $staff->assertCookie('damascene_staff_session')->assertCookie('XSRF-STAFF');
        $staff->assertCookieMissing('damascene_customer_session')->assertCookieMissing('XSRF-CUSTOMER');
        $this->get('/sanctum/csrf-cookie')->assertNotFound();
    }

    public function test_guest_cannot_read_either_portal_identity(): void
    {
        $this->getJson('/api/customers/me')->assertUnauthorized();
        $this->getJson('/api/staff/me')->assertUnauthorized();
    }

    public function test_bootstrap_reuses_the_encrypted_guest_cookie_and_rejects_untrusted_origins(): void
    {
        $first = $this->withHeader('Origin', 'http://localhost')->get('/sanctum/customers/csrf-cookie')->assertNoContent();
        $cookie = $first->getCookie('damascene_customer_session', false);
        $this->assertTrue($cookie->isHttpOnly());
        $this->assertFalse($first->getCookie('XSRF-CUSTOMER', false)->isHttpOnly());
        $this->assertDatabaseCount('sessions', 1);
        $this->withUnencryptedCookie($cookie->getName(), $cookie->getValue())
            ->get('/sanctum/customers/csrf-cookie')->assertNoContent();
        $this->assertDatabaseCount('sessions', 1);
        $this->assertSame('customer', DB::table('sessions')->value('scope'));

        $this->withHeader('Origin', 'https://untrusted.example')->get('/sanctum/staff/csrf-cookie')->assertForbidden();
        $this->assertDatabaseCount('sessions', 1);
    }

    public function test_only_configured_origins_receive_credentialed_cors_headers(): void
    {
        $this->withHeader('Origin', 'http://localhost:5173')
            ->get('/sanctum/customers/csrf-cookie')->assertNoContent()
            ->assertHeader('Access-Control-Allow-Origin', 'http://localhost:5173')
            ->assertHeader('Access-Control-Allow-Credentials', 'true');
        $this->withHeader('Origin', 'https://untrusted.example')
            ->get('/sanctum/customers/csrf-cookie')->assertForbidden()
            ->assertHeaderMissing('Access-Control-Allow-Origin');
        $preflight = $this->withHeaders([
            'Origin' => 'http://localhost:5173',
            'Access-Control-Request-Method' => 'POST',
            'Access-Control-Request-Headers' => 'authorization,content-type,ngrok-skip-browser-warning',
        ])->options('/api/customers/cart-summary')->assertNoContent()
            ->assertHeader('Access-Control-Allow-Credentials', 'true')
            ->assertHeader('Access-Control-Allow-Origin', 'http://localhost:5173');
        $this->assertStringContainsString('ngrok-skip-browser-warning', strtolower($preflight->headers->get('Access-Control-Allow-Headers')));
    }
}
