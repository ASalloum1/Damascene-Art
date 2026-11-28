<?php

namespace Tests;

use App\Models\User;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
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
}
