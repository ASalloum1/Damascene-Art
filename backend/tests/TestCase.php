<?php

namespace Tests;

use App\Models\User;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    private int $portalDevice = 0;

    protected function authenticateWithToken(User $user): static
    {
        auth()->forgetGuards();

        return $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    protected function bootstrapCustomerCsrf(): void
    {
        config(['portal-auth.customer_enabled' => true]);
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $response = $this->get('/sanctum/customers/csrf-cookie')->assertNoContent();
        $this->withUnencryptedCookie('damascene_customer_session', $response->getCookie('damascene_customer_session', false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $response->getCookie('XSRF-CUSTOMER', false)->getValue());
    }

    protected function signInPortal(User $user, string $password = 'password123'): static
    {
        $this->defaultCookies = [];
        $this->unencryptedCookies = [];
        $this->withoutHeader('Authorization')->withoutHeader('X-XSRF-TOKEN');
        $this->withServerVariables(['REMOTE_ADDR' => '192.0.2.'.(++$this->portalDevice)]);
        auth()->forgetGuards();
        $scope = $user->type === 'customers' ? 'customers' : 'staff';
        $cookie = $scope === 'customers' ? 'damascene_customer_session' : 'damascene_staff_session';
        $csrf = $scope === 'customers' ? 'XSRF-CUSTOMER' : 'XSRF-STAFF';
        $this->withHeader('Origin', 'http://localhost')->withCredentials();
        $bootstrap = $this->get('/sanctum/'.$scope.'/csrf-cookie')->assertNoContent();
        $this->withUnencryptedCookie($cookie, $bootstrap->getCookie($cookie, false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $bootstrap->getCookie($csrf, false)->getValue());
        $login = $this->postJson('/api/'.$scope.'/login', ['email' => $user->email, 'password' => $password])->assertOk();
        $this->withUnencryptedCookie($cookie, $login->getCookie($cookie, false)->getValue());
        $this->withHeader('X-XSRF-TOKEN', $login->getCookie($csrf, false)->getValue());

        return $this;
    }
}
