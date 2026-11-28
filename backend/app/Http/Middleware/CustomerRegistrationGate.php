<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Http\Request;
use Illuminate\Pipeline\Pipeline;
use Symfony\Component\HttpFoundation\Response;

class CustomerRegistrationGate
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! config('portal-auth.customer_enabled')) {
            return $next($request);
        }

        return app(Pipeline::class)->send($request)->through([
            EncryptCookies::class,
            AddQueuedCookiesToResponse::class,
            BootstrapPortalSession::class.':customer',
            PortalCsrf::class.':customer',
        ])->then($next);
    }
}
