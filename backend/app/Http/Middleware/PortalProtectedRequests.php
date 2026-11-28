<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class PortalProtectedRequests
{
    public function handle(Request $request, Closure $next, string $scope): Response
    {
        if ($scope === 'customer' && ! config('portal-auth.customer_enabled')) {
            return $next($request);
        }
        $hasCookie = $request->cookies->has('damascene_customer_session') || $request->cookies->has('damascene_staff_session');
        if ($request->bearerToken()) {
            return $hasCookie ? response()->json(['message' => 'Ambiguous credentials.'], 403) : $next($request);
        }
        if (! $hasCookie) {
            return $next($request);
        }

        $request->attributes->set('portal.protected', true);

        return app(BootstrapPortalSession::class)->handle($request, $next, $scope);
    }
}
