<?php

namespace Tests\Feature\Auth;

use App\Http\Middleware\PortalCsrf;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Http\Request;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Tests\TestCase;

class PortalCsrfTest extends TestCase
{
    public function test_mutation_requires_the_selected_scope_encrypted_csrf_header(): void
    {
        $store = new Store('customer', new ArraySessionHandler(120));
        $store->start();
        $middleware = app(PortalCsrf::class);
        $next = fn () => response()->noContent();
        $request = Request::create('/api/customers/login', 'POST');
        $request->setLaravelSession($store);
        $this->assertSame(419, $middleware->handle($request, $next, 'customer')->getStatusCode());

        $encrypt = app('encrypter');
        $staffToken = $encrypt->encrypt(CookieValuePrefix::create('XSRF-STAFF', $encrypt->getKey()).$store->token(), false);
        $request->headers->set('X-XSRF-TOKEN', $staffToken);
        $this->assertSame(419, $middleware->handle($request, $next, 'customer')->getStatusCode());
        $customerToken = $encrypt->encrypt(CookieValuePrefix::create('XSRF-CUSTOMER', $encrypt->getKey()).$store->token(), false);
        $request->headers->set('X-XSRF-TOKEN', $customerToken);
        $this->assertSame(204, $middleware->handle($request, $next, 'customer')->getStatusCode());
    }
}
