<?php

namespace Tests\Feature\Auth;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class TrustedProxyTest extends TestCase
{
    public function test_forwarded_origin_is_accepted_only_from_a_configured_proxy(): void
    {
        Route::get('/proxy-test', fn (Request $request) => response()->json(['origin' => $request->getSchemeAndHttpHost()]));
        config(['trustedproxy.proxies' => ['127.0.0.1']]);
        $headers = ['HTTP_HOST' => 'internal.example', 'HTTP_X_FORWARDED_HOST' => 'shop.example', 'HTTP_X_FORWARDED_PROTO' => 'https', 'HTTP_X_FORWARDED_PORT' => '443'];
        $this->call('GET', '/proxy-test', server: $headers + ['REMOTE_ADDR' => '127.0.0.1'])
            ->assertOk()->assertJsonPath('origin', 'https://shop.example');
        Request::setTrustedProxies([], 0);
        $this->call('GET', 'http://internal.example/proxy-test', server: $headers + ['REMOTE_ADDR' => '192.0.2.8'])
            ->assertOk()->assertJsonPath('origin', 'http://internal.example');
    }

    public function test_empty_allowlist_does_not_trust_hosted_environment_forwarded_headers(): void
    {
        Route::get('/proxy-test-empty', fn (Request $request) => response()->json(['origin' => $request->getSchemeAndHttpHost()]));
        config(['trustedproxy.proxies' => []]);
        Request::setTrustedProxies([], 0);
        $this->call('GET', 'http://app.on-forge.com/proxy-test-empty', server: [
            'REMOTE_ADDR' => '192.0.2.8', 'HTTP_X_FORWARDED_PROTO' => 'https', 'HTTP_X_FORWARDED_HOST' => 'evil.example',
        ])->assertOk()->assertJsonPath('origin', 'http://app.on-forge.com');
    }
}
